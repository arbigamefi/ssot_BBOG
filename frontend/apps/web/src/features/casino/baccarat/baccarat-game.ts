import { encodeBaccaratParams } from "@ssot/ssot/encoding";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import { FACTORS, type BaccaratSide } from "./baccarat-rules";

export const baccarat: Game<BaccaratSide> = {
  slug: "baccarat",
  opening: "player",
  encode: encodeBaccaratParams,
  maxPayout: (side) => factorRatio(FACTORS[side]),
  revealMs: { first: 6_900, between: 3_000, last: 5_200 }
};
