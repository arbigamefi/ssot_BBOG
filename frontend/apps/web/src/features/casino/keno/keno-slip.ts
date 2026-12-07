"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { Payout, SlipGame } from "../table/slip-parts";
import { drawsOf, useKenoCopy } from "./keno-copy";
import type { KenoBet } from "./keno-game";
import { kenoChance, kenoPayout } from "./keno-rules";

/** The keno bet as the slip and the receipt print it: the numbers picked and what all hit pays. */
export function useKenoSlip(room: GameRoom<KenoBet>): SlipGame {
  const copy = useKenoCopy();
  const { t } = copy;
  const picks = room.bet;
  const picked = picks.length;
  const bps = room.houseEdgeBps ?? 0;
  const outcome = outcomeOf("keno", room.outcome);
  const settled = outcome?.pickedNumbers ?? [];
  const draws = outcome ? drawsOf(outcome, bps) : [];
  const line = (numbers: readonly number[]) =>
    numbers.length === 0 ? t("slip.none") : t("slip.game", { numbers: copy.list(numbers) });
  const allHit: Payout = (perRound, houseEdgeBps) =>
    kenoPayout(perRound, picked, picked, houseEdgeBps);

  return {
    id: "keno",
    line: line(picks),
    chance: picked === 0 ? "0" : kenoChance(picked, bps),
    payout: allHit,
    lines:
      picked === 0 ? undefined : [{ label: t("slip.allHit", { count: picked }), payout: allHit }],
    missing:
      picked === 0
        ? { lead: t("selection.empty.lead"), body: t("selection.empty.body") }
        : undefined,
    receipt: {
      line: line(settled),
      rolled:
        draws.length === 0
          ? null
          : {
              text: copy.drewText(draws, settled.length),
              print: copy.drewPrint(draws, settled, "paper")
            }
    }
  };
}
