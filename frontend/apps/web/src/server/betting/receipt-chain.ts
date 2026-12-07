import {
  getAddress,
  parseEventLogs,
  type AbiEvent,
  type Address,
  type Hex,
  type PublicClient
} from "viem";
import { getCasinoFinancials } from "@ssot/bet-index/financials";
import { decodeHouseEdgeLog } from "@ssot/bet-index/house-edge";
import { extractPlayerPaymentProof } from "@ssot/bet-index/player-payment";
import { readSettledBetRefund } from "@ssot/bet-index/terminal-refund";
import { getContractAbis } from "@ssot/ssot/abis";
import { applyGameHubEventToBet, type BetRow, type GameHubEventName } from "@ssot/ssot/bets";
import { loadEmbeddedRelease } from "@ssot/ssot/release";

import { TERMINAL_GAMEHUB_EVENTS } from "../../features/betting/bet-state";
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

/** The bet's row after its logs, oldest first, with chain times and a settlement's unused stake. */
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
  let row: BetRow | undefined;
  for (const log of logs.sort(
    (a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex
  )) {
    let { args } = log;
    if (log.eventName === "BetFinalized") {
      try {
        args = {
          ...args,
          refundAmount: await readSettledBetRefund({ client, gameHub, betId, args })
        };
      } catch {
        // Preserve lifecycle facts; missing refund remains unknown to financial views.
      }
    }
    row = applyGameHubEventToBet(row, {
      args,
      blockNumber: Number(log.blockNumber),
      chainId,
      eventName: log.eventName,
      gameHub,
      txHash: log.transactionHash
    });
    const time = times.get(log.blockNumber);
    if (time == null) continue;
    if (log.eventName === "BetPlaced") row.placedAt = time;
    row.updatedAt = time;
  }
  return row;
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
  return chainState && row.state !== chainState
    ? { row: { ...row, state: chainState }, incomplete: true }
    : { row, incomplete: false };
}

/** A finished bet's row and payment, from its terminal transaction and the bet in storage. */
export async function proveTerminalTx({ txHash, ...query }: Query & { txHash: Hex }) {
  const { betId, client, gameHub } = loadGameHub(query);
  const read = (functionName: "getBet" | "getBetReferralPayees") =>
    client.readContract({ address: gameHub, abi: GameHubAbi, functionName, args: [betId] });
  const [bet, receipt, referrers] = await Promise.all([
    read("getBet") as Promise<any>,
    client.getTransactionReceipt({ hash: txHash }),
    read("getBetReferralPayees") as Promise<readonly [Address, Address]>
  ]);
  const terminal = (
    parseEventLogs({
      abi: GameHubAbi,
      eventName: [...TERMINAL_GAMEHUB_EVENTS],
      logs: receipt.logs
    }) as unknown as Array<BetLog & { address: Address }>
  ).find(
    (log) =>
      log.address.toLowerCase() === gameHub.toLowerCase() &&
      BigInt(log.args.positionId as bigint) === betId
  );
  if (!terminal) return null;

  const { timestamp } = await client.getBlock({ blockNumber: receipt.blockNumber });
  const row: BetRow = {
    asset: getAddress(bet.asset),
    betId: query.betId,
    chainId: query.chainId,
    gameHub,
    gameId: bet.gameId as Hex,
    id: `${query.chainId}:${gameHub.toLowerCase()}:${query.betId}`,
    lastEventName: terminal.eventName,
    lastTxHash: txHash,
    placedAt: secondsToMs(bet.placedAt),
    refundDeadline: secondsToMs(bet.refundDeadline),
    player: getAddress(bet.player),
    referrerL1: getAddress(referrers[0]),
    referrerL2: getAddress(referrers[1]),
    randomHash: bet.randomHash as Hex,
    requestId: String(bet.requestId),
    stake: String(bet.stake),
    terminalTxHash: txHash,
    updatedAt: Number(timestamp) * 1000,
    updatedBlock: Number(receipt.blockNumber),
    ...(await terminalFacts({ betId, client, gameHub, terminal, txHash }))
  };
  const edge =
    terminal.eventName === "BetFinalized"
      ? decodeHouseEdgeLog({
          betId,
          blockTimestamp: row.updatedAt,
          chainId: query.chainId,
          gameHub,
          receipt
        })
      : null;
  if (edge) row.houseEdge = houseEdgeFromEvent(edge.args);
  const amount = getCasinoFinancials(row)?.returned;
  const payment =
    amount == null
      ? undefined
      : extractPlayerPaymentProof({
          logs: receipt.logs,
          bank: getAddress(bet.bank),
          asset: getAddress(bet.asset),
          player: getAddress(bet.player),
          betId,
          amount
        });
  return { row, payment };
}

async function terminalFacts({
  betId,
  client,
  gameHub,
  terminal: { args, eventName },
  txHash
}: {
  betId: bigint;
  client: PublicClient;
  gameHub: Address;
  terminal: BetLog;
  txHash: Hex;
}): Promise<Pick<BetRow, "state"> & Partial<BetRow>> {
  if (eventName === "BetFinalized")
    return {
      state: "finalized",
      finalizedTxHash: txHash,
      payoutGross: String(args.payoutGross),
      payout: String(args.payoutNet),
      refundAmount: String(await readSettledBetRefund({ client, gameHub, betId, args }))
    };
  // ADR-0037 §7.4: the whole stake became a player payable; nothing was paid out.
  if (eventName === "BetVoided")
    return {
      state: "voided",
      voidedTxHash: txHash,
      refundAmount: String(args.stake),
      payout: "0",
      payoutGross: "0",
      voidCaller: getAddress(args.caller as string),
      voidSettlementErrorPrefix: args.settlementErrorPrefix as Hex
    };
  return {
    state: "refunded",
    refundedTxHash: txHash,
    refundAmount: String(args.refundAmount),
    payout: String(args.refundAmount)
  };
}

function houseEdgeFromEvent(args: Record<string, unknown>): BetRow["houseEdge"] {
  return {
    edge: String(args.edge),
    houseEdgeBps: Number(args.houseEdgeBps),
    lpRetained: String(args.lpRetained),
    operatorShare: String(args.operatorShare),
    protocolFee: String(args.protocolFee),
    r0: String(args.r0),
    r1: String(args.r1),
    r2: String(args.r2),
    usedTurnover: String(args.usedTurnover)
  };
}

function secondsToMs(value: unknown) {
  return Number(value ?? 0) > 0 ? Number(value) * 1000 : undefined;
}
