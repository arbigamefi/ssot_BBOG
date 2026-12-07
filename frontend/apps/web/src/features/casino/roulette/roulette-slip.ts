"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { SlipGame } from "../table/slip-parts";
import { useRouletteCopy } from "./roulette-copy";
import type { RouletteBet } from "./roulette-game";
import {
  coveredNumbers,
  numberRuns,
  rouletteChance,
  roulettePayout,
  spotsMatch
} from "./roulette-rules";

/** The roulette bet as the slip and the receipt print it. */
export function useRouletteSlip(room: GameRoom<RouletteBet>): SlipGame {
  const copy = useRouletteCopy();
  const { t } = copy;
  const spots = room.bet;
  const covered = coveredNumbers(spots);
  const k = covered.length;
  const covers = (numbers: readonly number[]) => t("slip.covers", { numbers: numberRuns(numbers) });

  // The receipt names the bet by the chips on the table when they are the bet that settled;
  // otherwise, as after a reload, by the numbers it covered.
  const outcome = outcomeOf("roulette", room.outcome);
  const selected = outcome?.selectedNumbers ?? [];
  const matched = outcome ? spotsMatch(spots, selected) : false;
  const receiptBet = matched
    ? copy.betName(spots)
    : selected.length === 1
      ? copy.spotName({ key: "number", n: selected[0]! }, "spot")
      : t("slip.numbers", { count: selected.length });
  const values = outcome?.rolls.map((roll) => roll.value) ?? [];
  const won = outcome?.rolls.filter((roll) => roll.won).length ?? 0;

  return {
    id: "roulette",
    line: t("slip.game", { bet: copy.betName(spots) ?? "–" }),
    covers: spots.length > 1 && k > 0 ? covers(covered) : undefined,
    chance: rouletteChance(k),
    payout: (perRound, bps) => roulettePayout(perRound, k, bps),
    missing: room.missing && {
      lead: t(`selection.${room.missing}.lead`),
      body: t(`selection.${room.missing}.body`)
    },
    receipt: {
      line: t("slip.game", { bet: receiptBet ?? "–" }),
      covers: selected.length > 1 && (!matched || spots.length > 1) ? covers(selected) : undefined,
      rolled:
        values.length === 0
          ? null
          : {
              text: copy.rolledText(values, won),
              print: copy.rolledPrint(values, won, "paper")
            }
    }
  };
}
