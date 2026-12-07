import { encodeRouletteParams, type RouletteParamsInput } from "@ssot/ssot/encoding";

import type { Game } from "../room/game";
import { coveredNumbers, rouletteSelection, rouletteSpot } from "./roulette-rules";

/** The spots with chips on them, by key. */
export type RouletteBet = readonly string[];

/** One chip is a bet of its spot's kind; several are the set of numbers they cover. */
export function rouletteParams(spots: RouletteBet): RouletteParamsInput {
  const name = spots.length === 1 ? rouletteSpot(spots[0]!)?.name : undefined;
  if (!name)
    return {
      kind: "bitmask",
      mask: coveredNumbers(spots).reduce((mask, n) => mask | (1n << BigInt(n)), 0n)
    };
  switch (name.key) {
    case "number":
      return { kind: "straight", number: name.n };
    case "dozen":
      return { kind: "dozen", dozen: (name.to / 12) as 1 | 2 | 3 };
    case "column":
      return { kind: "column", column: name.c as 1 | 2 | 3 };
    default:
      return { kind: name.key };
  }
}

const missing = (spots: RouletteBet) => rouletteSelection(coveredNumbers(spots).length);

export const roulette: Game<RouletteBet> = {
  slug: "roulette",
  // A chip on red, ready to play.
  opening: ["RED"],
  missing,
  encode: (spots) => encodeRouletteParams(rouletteParams(spots)),
  maxPayout: (spots) =>
    missing(spots)
      ? undefined
      : { numerator: 37n, denominator: BigInt(coveredNumbers(spots).length) },
  revealMs: { first: 6_600, between: 3_900, last: 5_900 }
};
