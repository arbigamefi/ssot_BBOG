import { encodePlinkoParams } from "@ssot/ssot/encoding";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import { FACTORS, type PlinkoRisk } from "./plinko-rules";

export const plinko: Game<PlinkoRisk> = {
  slug: "plinko",
  opening: "medium",
  encode: encodePlinkoParams,
  maxPayout: (risk) => factorRatio(Math.max(...FACTORS[risk])),
  revealMs: { first: 4_700, between: 600, last: 3_000 }
};
