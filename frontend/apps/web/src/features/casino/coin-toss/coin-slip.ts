"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { SlipGame } from "../table/slip-parts";
import { flipsOf, useCoinCopy } from "./coin-copy";
import { COIN_CHANCE, coinPayout, sideKey, type CoinSide } from "./coin-rules";

/** The coin toss bet as the slip and the receipt print it: the call, and what a match pays. */
export function useCoinSlip(room: GameRoom<CoinSide>): SlipGame {
  const copy = useCoinCopy();
  const { t } = copy;
  const outcome = outcomeOf("coin-toss", room.outcome);
  const flips = outcome ? flipsOf(outcome) : [];

  return {
    id: "coin",
    line: t("slip.game", { face: sideKey(room.bet) }),
    chance: COIN_CHANCE,
    payout: coinPayout,
    lines: [{ label: t("slip.match"), payout: coinPayout }],
    receipt: {
      line: t("slip.game", { face: sideKey(outcome?.chosen ?? room.bet) }),
      rolled:
        outcome && flips.length > 0
          ? {
              text: copy.landedText(flips, outcome.chosen),
              print: copy.landedPrint(flips, outcome.chosen)
            }
          : null
    }
  };
}
