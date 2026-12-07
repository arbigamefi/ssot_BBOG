import type { CasinoRoundPhase } from "./casino-round";
import type { StageReveal } from "./use-stage-reveal";

/**
 * Where the room's bet stands, for the table and the slip: the round's phase, or revealing from
 * the moment its number is in until the table has shown it.
 */
export type PlaceBetButtonPhase = CasinoRoundPhase | "revealing";

export function derivePlaceBetButtonPhase({
  roundPhase,
  activeBetState,
  activeBetId,
  stageReveal,
  revealedBetId
}: {
  roundPhase: CasinoRoundPhase;
  activeBetState?: string;
  activeBetId?: bigint;
  stageReveal?: StageReveal | null;
  /** The last bet whose result the room has shown, or could not show. */
  revealedBetId?: bigint | null;
}): PlaceBetButtonPhase {
  // The contract usually settles a bet in the transaction that brings its number, so the number is
  // in when the bet is finalized as well as when it is only ready.
  const numberIn =
    (activeBetState === "randomReady" || activeBetState === "finalized") &&
    activeBetId != null &&
    revealedBetId !== activeBetId;

  return numberIn || (stageReveal && stageReveal.phase !== "revealed") ? "revealing" : roundPhase;
}
