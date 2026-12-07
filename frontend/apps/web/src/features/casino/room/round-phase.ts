import type { DomainBet } from "@ssot/ssot";

/** Where the room's bet stands. The printing slip has copy for most: `casino.table.print.<phase>`. */
export type RoundPhase =
  | "idle"
  /** In the wallet, or its transaction is not confirmed yet. */
  | "placing"
  /** The random number is awaited. */
  | "waiting"
  /** The number is taking longer than it should. */
  | "slow"
  /** The number is in and the table is showing it. */
  | "revealing"
  | "settling"
  /** Nobody has settled the bet: the player can. */
  | "settleOffered"
  /** The number never came: the player can take the stake back. */
  | "refundable"
  /**
   * The number came but cannot be booked, so the bet waits to be settled or voided (ADR-0037 §7):
   * GameHub holds an unbooked receipt, or its settlement reverts.
   */
  | "unbooked"
  /** Settled, refunded or voided. */
  | "done"
  /** The bet cannot be read. */
  | "failed";

/** How long until a number counts as slow. */
export const SLOW_MS = 60_000;
/** How long the keeper has to settle a bet before the player is offered to. */
export const SETTLE_OFFER_MS = 30_000;

/** A chain time in seconds or a browser time in milliseconds, as milliseconds. */
export function toUnixMs(value: number | undefined) {
  if (!value || !Number.isFinite(value)) return undefined;
  return value > 1_000_000_000_000 ? value : value * 1_000;
}

export function isOverdue(bet: Pick<DomainBet, "placedAt" | "refundDeadline">, now: number) {
  const placedAt = toUnixMs(bet.placedAt);
  return (placedAt != null && now - placedAt >= SLOW_MS) || pastDeadline(bet, now);
}

const pastDeadline = ({ refundDeadline }: Pick<DomainBet, "refundDeadline">, now: number) =>
  refundDeadline > 0 && now >= refundDeadline * 1_000;

/** What the room knows of a bet beyond the bet itself. */
export type BetKnowledge = {
  /** When the room first saw the number in. */
  randomReadyAt?: number;
  /** Whether GameHub holds a number it has not booked. The refund is offered only once it does not. */
  unbookedNumber?: boolean;
  /** The contract refused to settle the bet. */
  settlementReverted?: boolean;
};

export function betPhase(
  bet: Pick<DomainBet, "state" | "placedAt" | "refundDeadline">,
  { randomReadyAt, unbookedNumber, settlementReverted }: BetKnowledge,
  now: number
): RoundPhase {
  if (bet.state === "placed") {
    if (unbookedNumber) return "unbooked";
    if (unbookedNumber === false && pastDeadline(bet, now)) return "refundable";
    return isOverdue(bet, now) ? "slow" : "waiting";
  }
  if (bet.state === "randomReady") {
    if (settlementReverted) return "unbooked";
    return randomReadyAt != null && now - randomReadyAt >= SETTLE_OFFER_MS
      ? "settleOffered"
      : "settling";
  }
  return "done";
}
