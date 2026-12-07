import { encodePlinkoParams } from "@ssot/ssot/encoding";
import { PLINKO_FACTORS } from "@ssot/ssot/payout-factors";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import type { PlinkoRisk } from "./plinko-rules";

export const plinko: Game<PlinkoRisk> = {
  slug: "plinko",
  opening: "medium",
  encode: encodePlinkoParams,
  maxPayout: (risk) => factorRatio(Math.max(...PLINKO_FACTORS[risk])),
  revealMs: { first: 4_700, between: 600, last: 3_000 }
};
