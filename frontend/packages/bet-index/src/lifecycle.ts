import type { Address, Hex } from "viem";
import type {
  BetIndexEvent,
  BetLifecycleState,
  BetRow,
  GameHubLifecycleEventName
} from "./types.js";

/** States after which a bet never changes again. A void ends a bet like a settlement or a refund. */
const TERMINAL_BET_STATES = ["finalized", "refunded", "voided"] as const;

export function isTerminalBetState(
  state: string | null | undefined
): state is (typeof TERMINAL_BET_STATES)[number] {
  return (TERMINAL_BET_STATES as readonly string[]).includes(state ?? "");
}

/** GameHub events that end a bet. */
export const TERMINAL_GAMEHUB_EVENTS = ["BetFinalized", "BetRefunded", "BetVoided"] as const;

export function isTerminalGameHubEvent(eventName: string) {
  return (TERMINAL_GAMEHUB_EVENTS as readonly string[]).includes(eventName);
}

type BetLifecycleEvent = BetIndexEvent & { eventName: GameHubLifecycleEventName };

const LIFECYCLE_EVENTS: readonly string[] = [
  "BetPlaced",
  "BetRandomReady",
  ...TERMINAL_GAMEHUB_EVENTS
];

export function isLifecycleEvent(event: BetIndexEvent): event is BetLifecycleEvent {
  return LIFECYCLE_EVENTS.includes(event.eventName);
}

export function betIdOf(event: BetIndexEvent) {
  return String(event.args.positionId ?? event.args.betId ?? "0");
}

export function betKey(chainId: number, gameHub: string, betId: string | number | bigint) {
  return `${Number(chainId)}:${gameHub.toLowerCase()}:${String(betId)}`;
}

export function compareEvents(
  a: Pick<BetIndexEvent, "blockNumber" | "logIndex">,
  b: Pick<BetIndexEvent, "blockNumber" | "logIndex">
) {
  const blockDelta = Number(a.blockNumber - b.blockNumber);
  if (blockDelta !== 0) return blockDelta;
  return a.logIndex - b.logIndex;
}

export function foldBetIndexEvents(events: readonly BetIndexEvent[]) {
  const rows = new Map<string, BetRow>();
  const sorted = [...events].sort(compareEvents);

  for (const event of sorted) {
    if (!isLifecycleEvent(event)) continue;
    const key = betKey(event.chainId, event.gameHub, betIdOf(event));
    rows.set(key, applyEventToBet(rows.get(key), event));
  }

  return [...rows.values()];
}

export function applyEventToBet(prev: BetRow | undefined, event: BetLifecycleEvent): BetRow {
  const betId = betIdOf(event);
  const timestamp = eventTimestampMs(event);
  const next: BetRow = prev
    ? { ...prev }
    : {
        betId,
        chainId: event.chainId,
        gameHub: event.gameHub.toLowerCase() as Address,
        id: betKey(event.chainId, event.gameHub, betId),
        lastEventName: event.eventName,
        lastTxHash: event.txHash,
        state: "placed",
        updatedAt: timestamp,
        updatedBlock: Number(event.blockNumber)
      };

  if (event.eventName === "BetPlaced") {
    if (event.args.gameId) next.gameId = event.args.gameId as BetRow["gameId"];
    if (event.args.asset) next.asset = event.args.asset as BetRow["asset"];
    if (event.args.player) next.player = event.args.player as BetRow["player"];
    if (event.args.user && !next.player) next.player = event.args.user as BetRow["player"];
    if (event.args.referrerL1) {
      next.referrerL1 = event.args.referrerL1 as BetRow["referrerL1"];
    }
    if (event.args.referrerL2) {
      next.referrerL2 = event.args.referrerL2 as BetRow["referrerL2"];
    }
    if (event.args.stake != null) next.stake = toBigintString(event.args.stake);
    if (event.args.requestId != null) next.requestId = toBigintString(event.args.requestId);
    next.placedBlock = Number(event.blockNumber);
    next.placedAt = timestamp;
    if (event.args.refundDeadline != null)
      next.refundDeadline = Number(event.args.refundDeadline) * 1000;
  }

  if (event.eventName === "BetRandomReady") {
    if (event.args.requestId != null) next.requestId = toBigintString(event.args.requestId);
    if (event.args.randomHash) next.randomHash = event.args.randomHash as BetRow["randomHash"];
  }

  if (event.eventName === "BetFinalized") {
    if (event.args.payoutGross != null) next.payoutGross = toBigintString(event.args.payoutGross);
    if (event.args.payoutNet != null) next.payout = toBigintString(event.args.payoutNet);
    if (event.args.refundAmount != null)
      next.refundAmount = toBigintString(event.args.refundAmount);
    next.terminalTxHash = event.txHash;
    next.finalizedTxHash = event.txHash;
  }

  if (event.eventName === "BetRefunded") {
    if (event.args.refundAmount != null) {
      next.refundAmount = toBigintString(event.args.refundAmount);
      next.payout = next.refundAmount;
    }
    next.terminalTxHash = event.txHash;
    next.refundedTxHash = event.txHash;
  }

  // ADR-0037 §7.4: the whole stake becomes a player payable; nothing is paid out or consumed.
  if (event.eventName === "BetVoided") {
    if (event.args.stake != null) {
      const stake = toBigintString(event.args.stake);
      next.stake ??= stake;
      next.refundAmount = stake;
    }
    next.payout = "0";
    next.payoutGross = "0";
    if (typeof event.args.caller === "string")
      next.voidCaller = event.args.caller.toLowerCase() as Address;
    if (typeof event.args.settlementErrorPrefix === "string")
      next.voidSettlementErrorPrefix = event.args.settlementErrorPrefix.toLowerCase() as Hex;
    next.terminalTxHash = event.txHash;
    next.voidedTxHash = event.txHash;
  }

  const eventBlock = Number(event.blockNumber);
  // Mirrors upsertBetRow: an older event, or an open-state event after the end, is not the latest event.
  const latest =
    eventBlock >= next.updatedBlock &&
    !(isTerminalBetState(next.state) && !isTerminalGameHubEvent(event.eventName));
  next.state = reduceState(next.state, event.eventName);
  next.updatedBlock = Math.max(next.updatedBlock, eventBlock);
  if (latest) {
    next.lastTxHash = event.txHash;
    next.lastEventName = event.eventName;
    next.updatedAt = timestamp;
  }
  return next;
}

function eventTimestampMs(event: BetIndexEvent) {
  return event.blockTimestamp ?? Date.now();
}

function reduceState(
  prev: BetLifecycleState,
  eventName: BetIndexEvent["eventName"]
): BetLifecycleState {
  if (eventName === "BetVoided") return "voided";
  if (eventName === "BetRefunded") return "refunded";
  if (eventName === "BetFinalized") return "finalized";
  if (eventName === "BetRandomReady") return isTerminalBetState(prev) ? prev : "randomReady";
  return prev;
}

function toBigintString(v: unknown): string {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number") return BigInt(v).toString();
  if (typeof v === "string") {
    if (v.startsWith("0x")) {
      try {
        return BigInt(v).toString();
      } catch {
        return v;
      }
    }
    if (/^\d+$/.test(v)) return v;
  }
  return String(v);
}
