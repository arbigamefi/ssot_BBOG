import {
  getAddress,
  parseEventLogs,
  type Abi,
  type Address,
  type Hex,
  type PublicClient
} from "viem";
import { decodeHouseEdgeLog, houseEdgeFromArgs } from "./house-edge.js";
import { applyEventToBet, betKey, TERMINAL_GAMEHUB_EVENTS } from "./lifecycle.js";
import { enrichFinalizedBetEvents } from "./terminal-refund.js";
import type { BetIndexEvent, BetRow } from "./types.js";

type StoredBet = {
  asset: Address;
  bank: Address;
  gameId: Hex;
  placedAt: bigint | number;
  player: Address;
  randomHash: Hex;
  refundDeadline: bigint | number;
  requestId: bigint | number;
  stake: bigint | number;
};

type TerminalLog = {
  address: Address;
  args: Record<string, unknown>;
  eventName: (typeof TERMINAL_GAMEHUB_EVENTS)[number];
  logIndex: number;
};

/**
 * A finished bet's row from its terminal transaction and the bet in storage, with the receipt and
 * the settlement's HouseEdgeAllocated event; null when the transaction did not end the bet.
 */
export async function readTerminalBet({
  abi,
  betId,
  chainId,
  client,
  gameHub,
  txHash
}: {
  abi: Abi;
  betId: bigint;
  chainId: number;
  client: Pick<PublicClient, "getBlock" | "getTransactionReceipt" | "readContract">;
  gameHub: Address;
  txHash: Hex;
}) {
  const read = (functionName: "getBet" | "getBetReferralPayees") =>
    client.readContract({ address: gameHub, abi, functionName, args: [betId] });
  const [stored, receipt, payees] = await Promise.all([
    read("getBet"),
    client.getTransactionReceipt({ hash: txHash }),
    read("getBetReferralPayees")
  ]);
  const bet = stored as StoredBet;
  const [referrerL1, referrerL2] = payees as readonly [Address, Address];

  const logs = parseEventLogs({
    abi,
    eventName: [...TERMINAL_GAMEHUB_EVENTS],
    logs: receipt.logs
  }) as unknown as TerminalLog[];
  const terminal = logs.find(
    (log) => getAddress(log.address) === getAddress(gameHub) && log.args.positionId === betId
  );
  if (!terminal) return null;

  const { timestamp } = await client.getBlock({ blockNumber: receipt.blockNumber });
  const blockTimestamp = Number(timestamp) * 1000;
  const [event] = await enrichFinalizedBetEvents(client, [
    {
      args: terminal.args,
      blockNumber: receipt.blockNumber,
      blockTimestamp,
      chainId,
      eventName: terminal.eventName,
      gameHub,
      logIndex: terminal.logIndex,
      txHash
    }
  ]);
  const open: BetRow = {
    id: betKey(chainId, gameHub, betId),
    chainId,
    gameHub,
    betId: betId.toString(),
    state: "placed",
    gameId: bet.gameId,
    asset: getAddress(bet.asset),
    player: getAddress(bet.player),
    referrerL1: getAddress(referrerL1),
    referrerL2: getAddress(referrerL2),
    stake: String(bet.stake),
    requestId: String(bet.requestId),
    randomHash: bet.randomHash,
    placedAt: secondsToMs(bet.placedAt),
    refundDeadline: secondsToMs(bet.refundDeadline),
    updatedAt: blockTimestamp,
    updatedBlock: Number(receipt.blockNumber),
    lastTxHash: txHash,
    lastEventName: terminal.eventName
  };
  const row = applyEventToBet(open, event as BetIndexEvent & Pick<TerminalLog, "eventName">);
  const houseEdgeEvent = decodeHouseEdgeLog({ betId, blockTimestamp, chainId, gameHub, receipt });
  const houseEdge = houseEdgeFromArgs(houseEdgeEvent?.args);
  return {
    row: houseEdge ? { ...row, houseEdge } : row,
    bank: getAddress(bet.bank),
    houseEdgeEvent,
    logs: receipt.logs
  };
}

function secondsToMs(value: bigint | number) {
  return Number(value) > 0 ? Number(value) * 1000 : undefined;
}
