import { encodeKenoParams } from "@ssot/ssot/encoding";

import { factorRatio } from "../payout";
import type { Game } from "../room/game";
import { topGain } from "./keno-rules";

/** The numbers picked, 1 to 15. */
export type KenoBet = readonly number[];

export const keno: Game<KenoBet> = {
  slug: "keno",
  opening: [],
  missing: (picks) => (picks.length === 0 ? "empty" : undefined),
  encode: (picks) => encodeKenoParams(picks.reduce((mask, n) => mask | (1n << BigInt(n - 1)), 0n)),
  maxPayout: (picks) => {
    const gain = topGain(picks.length);
    return gain == null ? undefined : factorRatio(gain);
  },
  revealMs: { first: 5_900, between: 2_700, last: 4_600 }
};
