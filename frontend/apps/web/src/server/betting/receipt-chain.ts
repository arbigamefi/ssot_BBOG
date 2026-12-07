import { getAddress, type AbiEvent, type Hex, type PublicClient } from "viem";
import { getCasinoFinancials } from "@ssot/bet-index/financials";
import { foldBetIndexEvents, TERMINAL_GAMEHUB_EVENTS } from "@ssot/bet-index/lifecycle";
import { extractPlayerPaymentProof } from "@ssot/bet-index/player-payment";
import { readTerminalBet } from "@ssot/bet-index/terminal-bet";
import { readSettledBetRefund } from "@ssot/bet-index/terminal-refund";
import type { BetIndexEvent, BetRow, GameHubEventName } from "@ssot/bet-index/types";
import { getContractAbis } from "@ssot/ssot/abis";
import { loadEmbeddedRelease } from "@ssot/ssot/release";

import { lastBlockAtOrBefore } from "../block-time";
import { createServerPublicClient } from "../rpc-client";

const { GameHubAbi } = getContractAbis();

// A VRF result before the terminal second is searched for in at most this many blocks from the placement block on.
const READY_SEARCH_BLOCKS = 10_000n;
// The blocks ending at a second's last block that hold all of that second: five since Denim, one before.
const SECOND_WINDOW_BLOCKS = 10n;
// Blocks per eth_getLogs, first and last included: Base's public RPC takes 201 (HTTP 413 above).
const LOG_CHUNK_BLOCKS = 200n;
// Blocks younger than this are left out, so their logs and timestamps have reached every node.
const CONFIRMATION_SECONDS = 4n;
// SSOTTypes.BetState (None, Held, PendingVRF, RandomReady, Settled, Refunded, Voided) as the receipt row names it.
const CHAIN_BET_STATES: Partial<Record<number, BetRow["state"]>> = {
  1: "placed",
  2: "placed",
  3: "randomReady",
  4: "finalized",
  5: "refunded",
  6: "voided"
};

type Query = { betId: string; chainId: number; client?: PublicClient };

type BetLog = {
  eventName: GameHubEventName;
  args: Record<string, unknown>;
  blockNumber: bigint;
  logIndex: number;
  transactionHash: Hex;
};

function loadGameHub({ betId, chainId, client }: Query) {
  const result = loadEmbeddedRelease(chainId);
  if (!result.ok) throw new Error(result.error);
  return {
    betId: BigInt(betId),
    client: client ?? createServerPublicClient(chainId),
    gameHub: getAddress(result.release.contracts.gameHub),
    releaseBlock: BigInt(result.release.meta?.blockNumber ?? 0)
  };
}

type GameHub = ReturnType<typeof loadGameHub>;

async function getBetLogs(
  { betId, client, gameHub }: GameHub,
  eventNames: readonly GameHubEventName[],
  fromBlock: bigint,
  toBlock: bigint
) {
  const found: BetLog[] = [];
  for (const eventName of eventNames) {
    const logs = await client.getLogs({
      address: gameHub,
      args: { positionId: betId },
      event: GameHubAbi.find(
        (item) => item.type === "event" && item.name === eventName
      ) as AbiEvent,
      fromBlock,
      toBlock
    } as Parameters<PublicClient["getLogs"]>[0]);
    for (const log of logs as unknown as BetLog[])
      found.push({ ...log, eventName, args: log.args ?? {} });
  }
  return found;
}

/** The bet's row after its logs, with chain times and a settlement's unused stake. */
async function rowFromLogs({ betId, client, gameHub }: GameHub, chainId: number, logs: BetLog[]) {
  const times = new Map<bigint, number>();
  await Promise.all(
    [...new Set(logs.map((log) => log.blockNumber))].map(async (blockNumber) => {
      try {
        times.set(blockNumber, Number((await client.getBlock({ blockNumber })).timestamp) * 1000);
      } catch {
        // The row keeps the time it was read.
      }
    })
  );
  const events = await Promise.all(
    logs.map(async ({ args, blockNumber, eventName, logIndex, transactionHash }) => {
      const event: BetIndexEvent = {
        args,
        blockNumber,
        blockTimestamp: times.get(blockNumber),
        chainId,
        eventName,
        gameHub,
        logIndex,
        txHash: transactionHash
      };
      if (eventName !== "BetFinalized") return event;
      try {
        const refundAmount = await readSettledBetRefund({ client, gameHub, betId, args });
        return { ...event, args: { ...args, refundAmount } };
      } catch {
        // Preserve lifecycle facts; missing refund remains unknown to financial views.
        return event;
      }
    })
  );
  return foldBetIndexEvents(events)[0];
}

/**
 * A bet from the chain when the durable index has no row. `getBet` gives the placement and terminal seconds, so only
 * their blocks are queried, a few each however long the bet was open; a VRF result before the terminal second is
 * searched for in at most READY_SEARCH_BLOCKS blocks from the placement block on, its own second included. When the
 * logs found stop short of the state in storage, the row carries that state, without the amounts and transactions
 * that were not found, and `incomplete` is set: it never reads as the receipt of an earlier state.
 */
export async function findBetOnChain(
  query: Query
): Promise<{ row: BetRow; incomplete: boolean } | "missing" | null> {
  const hub = loadGameHub(query);
  const { client, releaseBlock } = hub;
  const bet = (await client
    .readContract({
      address: hub.gameHub,
      abi: GameHubAbi,
      functionName: "getBet",
      args: [hub.betId]
    })
    .catch((error: unknown) => {
      if (/\bBetNotFound\b/.test(error instanceof Error ? error.message : "")) return undefined;
      throw error;
    })) as
    | { placedAt?: bigint | number; resolvedAt?: bigint | number; state?: bigint | number }
    | undefined;
  const placedAt = BigInt(bet?.placedAt ?? 0);
  if (placedAt === 0n) return "missing";
  const resolvedAt = BigInt(bet?.resolvedAt ?? 0);
  const chainState = CHAIN_BET_STATES[Number(bet?.state ?? 0)];
  const { number, timestamp } = await client.getBlock();
  if (number == null) throw new Error("The latest block has no number");
  const latest = { number, timestamp };
  const secondWindow = async (second: bigint) => {
    const toBlock = await lastBlockAtOrBefore(client, second, latest, releaseBlock);
    const start = toBlock - SECOND_WINDOW_BLOCKS + 1n;
    return { fromBlock: start > releaseBlock ? start : releaseBlock, toBlock };
  };

  // The two seconds are located concurrently: each search is a few sequential block reads.
  const [placement, terminal] = await Promise.all([
    secondWindow(placedAt),
    resolvedAt > 0n ? secondWindow(resolvedAt) : undefined
  ]);
  const logs = await getBetLogs(hub, ["BetPlaced"], placement.fromBlock, placement.toBlock);
  const placed = logs[0];
  if (!placed) return null;
  if (terminal)
    logs.push(
      ...(await getBetLogs(
        hub,
        ["BetRandomReady", ...TERMINAL_GAMEHUB_EVENTS],
        terminal.fromBlock,
        terminal.toBlock
      ))
    );
  // A result delivered before the terminal second, or not yet followed by one, is searched for from the placement
  // block, up to the confirmed head: three confirmations take only 0.6 s at five blocks a second, so the result can
  // land in the placement's own second.
  if (
    !logs.some((log) => log.eventName === "BetRandomReady") &&
    (chainState === "randomReady" || chainState === "finalized" || chainState === "voided")
  ) {
    let end = await lastBlockAtOrBefore(
      client,
      latest.timestamp - CONFIRMATION_SECONDS,
      latest,
      releaseBlock
    );
    if (terminal && end >= terminal.fromBlock) end = terminal.fromBlock - 1n;
    const searchEnd = placed.blockNumber + READY_SEARCH_BLOCKS - 1n;
    if (end > searchEnd) end = searchEnd;
    // One chunk at a time: the result usually arrives within seconds.
    for (let from = placed.blockNumber; from <= end; from += LOG_CHUNK_BLOCKS) {
      const chunkEnd = from + LOG_CHUNK_BLOCKS - 1n;
      const ready = await getBetLogs(
        hub,
        ["BetRandomReady"],
        from,
        chunkEnd < end ? chunkEnd : end
      );
      logs.push(...ready);
      if (ready.length) break;
    }
  }

  const row = await rowFromLogs(hub, query.chainId, logs);
  if (!row) return null;
  row.placedAt = Number(placedAt) * 1000;
  return chainState && row.state !== chainState
    ? { row: { ...row, state: chainState }, incomplete: true }
    : { row, incomplete: false };
}

/** A finished bet's row and payment, from its terminal transaction and the bet in storage. */
export async function proveTerminalTx({ txHash, ...query }: Query & { txHash: Hex }) {
  const { betId, client, gameHub } = loadGameHub(query);
  const terminal = await readTerminalBet({
    abi: GameHubAbi,
    betId,
    chainId: query.chainId,
    client,
    gameHub,
    txHash
  });
  if (!terminal) return null;
  const { bank, logs, row } = terminal;
  const amount = getCasinoFinancials(row)?.returned;
  const payment =
    amount == null
      ? undefined
      : extractPlayerPaymentProof({
          logs,
          bank,
          asset: row.asset!,
          player: row.player!,
          betId,
          amount
        });
  return { row, payment };
}
