import type { Hex } from "@ssot/ssot/sdk";

import type { GameSlug } from "../games";
import type { Ratio } from "../payout";

/** A game as its room needs it. `Bet` is what the player chooses on the table. */
export type Game<Bet> = {
  slug: GameSlug;
  /** The bet the table opens with. */
  opening: Bet;
  /** Why a bet cannot be placed yet: nothing is chosen, or everything is. */
  missing?: (bet: Bet) => "empty" | "all" | undefined;
  /** The bet as the game's module reads it. */
  encode: (bet: Bet) => Hex;
  /** The most the module can pay on the bet, per unit staked: what the pool must be able to hold. */
  maxPayout: (bet: Bet) => Ratio | undefined;
  revealMs: RevealMs;
};

/**
 * How long the table may take to show a result before the room stops waiting for it, in ms: the
 * first round, each round between it and the last, and the last of several. Each motion ends on a
 * deadline of its own, a little sooner; the motions' tests hold them to it.
 */
export type RevealMs = { first: number; between: number; last: number };

export function revealTimeout({ first, between, last }: RevealMs, rounds: number) {
  const later = Math.max(1, rounds) - 1;
  return first + Math.max(0, later - 1) * between + Math.min(1, later) * last;
}
