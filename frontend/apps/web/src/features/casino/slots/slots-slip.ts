"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { SlipGame } from "../table/slip-parts";
import { spinsOf, useSlotsCopy } from "./slots-copy";
import { PAY_LINES, slotsChance, slotsPayout } from "./slots-rules";

/** The slots bet as the slip and the receipt print it: what each line pays for the stake. */
export function useSlotsSlip(room: GameRoom<null>): SlipGame {
  const copy = useSlotsCopy();
  const { t } = copy;
  const outcome = outcomeOf("slots", room.outcome);
  const spins = outcome ? spinsOf(outcome) : [];
  const line = t("slip.game");

  return {
    id: "slots",
    line,
    chance: slotsChance(),
    payout: (perRound, bps) => slotsPayout(perRound, 64, bps),
    lines: PAY_LINES.map(({ key, multiple }) => ({
      label: t(`slip.pays.${key}`),
      payout: (perRound, bps) => slotsPayout(perRound, multiple, bps)
    })),
    receipt: {
      line,
      rolled:
        spins.length === 0
          ? null
          : { text: copy.rolledText(spins), print: copy.rolledPrint(spins, "paper") }
    }
  };
}
