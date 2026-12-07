import { encodeDiceParams } from "@ssot/ssot/encoding";

import type { Game } from "../room/game";
import { diceWins, type DiceBet } from "./dice-rules";

export const dice: Game<DiceBet> = {
  slug: "dice",
  opening: { direction: "under", line: 50 },
  encode: ({ direction, line }) => encodeDiceParams({ direction, target: line }),
  maxPayout: ({ direction, line }) => ({
    numerator: 100n,
    denominator: BigInt(diceWins(direction, line))
  }),
  revealMs: { first: 5_900, between: 1_700, last: 2_900 }
};
