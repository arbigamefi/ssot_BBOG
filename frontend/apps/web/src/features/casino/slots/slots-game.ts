import { encodeSlotsParams } from "@ssot/ssot/encoding";

import type { Game } from "../room/game";
import { slotsOdds } from "./slots-rules";

/** There is nothing to choose. */
export const slots: Game<null> = {
  slug: "slots",
  opening: null,
  encode: () => encodeSlotsParams("classic"),
  maxPayout: () => slotsOdds.top,
  revealMs: { first: 6_900, between: 3_300, last: 5_400 }
};
