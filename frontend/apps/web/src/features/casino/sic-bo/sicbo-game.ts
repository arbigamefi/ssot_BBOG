import { encodeSicBoParams } from "@ssot/ssot/encoding";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import { topFactor, type Area } from "./sicbo-rules";

export const sicBo: Game<Area> = {
  slug: "sic-bo",
  opening: { kind: "small", value: 0 },
  encode: encodeSicBoParams,
  maxPayout: (area) => factorRatio(topFactor(area)),
  revealMs: { first: 3_700, between: 1_700, last: 3_200 }
};
