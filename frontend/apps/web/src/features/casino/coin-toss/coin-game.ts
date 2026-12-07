import { encodeCoinTossParams } from "@ssot/ssot/encoding";

import type { Game } from "../room/game";
import type { CoinSide } from "./coin-rules";

export const coinToss: Game<CoinSide> = {
  slug: "coin-toss",
  opening: "HEADS",
  encode: (side) => encodeCoinTossParams(side === "TAILS"),
  maxPayout: () => ({ numerator: 2n, denominator: 1n }),
  revealMs: { first: 3_900, between: 1_000, last: 2_300 }
};
