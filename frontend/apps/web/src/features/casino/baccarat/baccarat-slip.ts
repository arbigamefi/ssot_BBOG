"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { SlipGame } from "../table/slip-parts";
import { useBaccaratCopy } from "./baccarat-copy";
import { baccaratPayout, sideChance, type BaccaratSide } from "./baccarat-rules";

/** The baccarat bet as the slip and the receipt print it: the side, and what a win on it pays. */
export function useBaccaratSlip(room: GameRoom<BaccaratSide>): SlipGame {
  const copy = useBaccaratCopy();
  const { t } = copy;
  const side = room.bet;
  const outcome = outcomeOf("baccarat", room.outcome);
  const hands = outcome?.rolls ?? [];

  return {
    id: "baccarat",
    line: t("slip.game", { side }),
    chance: sideChance(side),
    payout: (perRound, houseEdgeBps) => baccaratPayout(perRound, side, houseEdgeBps),
    receipt: {
      line: t("slip.game", { side: outcome?.side ?? side }),
      rolled:
        outcome && hands.length > 0
          ? {
              text: copy.cameText(hands, outcome.side),
              detail: copy.handLines(hands)
            }
          : null
    }
  };
}
