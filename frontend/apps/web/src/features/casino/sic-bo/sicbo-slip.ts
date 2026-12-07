"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { Payout, SlipGame } from "../table/slip-parts";
import { useSicBoCopy } from "./sicbo-copy";
import { factorPayout } from "../payout";
import { areaChance, headlineFactor, type Area } from "./sicbo-rules";

/**
 * The sic bo bet as the slip and the receipt print it: the area, and what a win on it pays. A
 * single face pays for every die that shows it, so the slip lists one, two and three dice.
 */
export function useSicBoSlip(room: GameRoom<Area>): SlipGame {
  const copy = useSicBoCopy();
  const { t } = copy;
  const area = room.bet;
  const outcome = outcomeOf("sic-bo", room.outcome);
  const rolls = outcome?.rolls ?? [];
  const bet: Area = outcome ? { kind: outcome.betKind, value: outcome.betValue } : area;
  const factor = headlineFactor(area);
  const paysTimes =
    (count: number): Payout =>
    (perRound, houseEdgeBps) =>
      factorPayout(perRound, factor * count, houseEdgeBps);

  return {
    id: "sicbo",
    line: t("slip.game", { area: copy.area(area) }),
    chance: areaChance(area),
    payout: paysTimes(1),
    lines:
      area.kind === "singleFace"
        ? [1, 2, 3].map((count) => ({
            label: t("slip.dice", { count }),
            payout: paysTimes(count)
          }))
        : undefined,
    receipt: {
      line: t("slip.game", { area: copy.area(bet) }),
      rolled:
        outcome && rolls.length > 0
          ? { text: copy.rolledText(rolls, bet), print: copy.rolledPrint(rolls, bet) }
          : null
    }
  };
}
