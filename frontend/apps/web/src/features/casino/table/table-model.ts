import type { RoundPhase } from "../room/round-phase";

// What the table and the printer's status light make of a bet's phase (04-page-blueprints.md §4).

/** The printer's status line: one light and its text. `null` leaves both off and blank. */
export type PrinterState = "ready" | "waiting" | "received" | "printing" | "printed" | null;

export function printerState({
  phase,
  revealing,
  receipt,
  printed
}: {
  phase: RoundPhase;
  /** The table is rolling the ball to the number. */
  revealing: boolean;
  /** The receipt is on the slip. */
  receipt: boolean;
  /** Its print has finished. */
  printed: boolean;
}): PrinterState {
  if (receipt) return printed ? "printed" : "printing";
  if (revealing || phase === "revealing") return "received";
  switch (phase) {
    case "idle":
      return "ready";
    case "waiting":
    case "slow":
      return "waiting";
    case "settling":
    case "settleOffered":
    case "done":
      return "printing";
    default:
      return null;
  }
}

/**
 * The table's waiting motion runs while the random number is awaited, and on until the table has
 * read it: the ball is still rolling when it turns for its number.
 */
export function awaitsNumber(phase: RoundPhase) {
  return phase === "waiting" || phase === "slow" || phase === "revealing";
}
