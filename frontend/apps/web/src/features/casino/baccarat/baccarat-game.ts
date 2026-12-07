import { encodeBaccaratParams } from "@ssot/ssot/encoding";
import { BACCARAT_FACTORS } from "@ssot/ssot/payout-factors";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import type { BaccaratSide } from "./baccarat-rules";

export const baccarat: Game<BaccaratSide> = {
  slug: "baccarat",
  opening: "player",
  encode: encodeBaccaratParams,
  maxPayout: (side) => factorRatio(BACCARAT_FACTORS[side]),
  revealMs: { first: 6_900, between: 3_000, last: 5_200 }
};
