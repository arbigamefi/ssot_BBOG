import type { GameHubLog } from "./gamehub-logs.js";
import type { KeeperEvent, KeeperEventSource } from "./types.js";

/** The queue event for a BetPlaced or BetRandomReady log, or null for a log without a bet. */
export function betEventFromLog(
  source: KeeperEventSource,
  eventName: "BetPlaced" | "BetRandomReady",
  { args, blockNumber, transactionHash }: GameHubLog
): KeeperEvent | null {
  if (args?.positionId == null) return null;
  return {
    source,
    betId: BigInt(args.positionId as bigint),
    requestId: args.requestId == null ? undefined : BigInt(args.requestId as bigint),
    blockNumber,
    ...(eventName === "BetRandomReady" ? { resultBlockNumber: blockNumber } : {}),
    txHash: transactionHash,
    receivedAt: Date.now()
  };
}
