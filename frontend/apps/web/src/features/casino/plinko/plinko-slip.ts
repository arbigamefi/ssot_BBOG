"use client";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import type { Payout, SlipGame } from "../table/slip-parts";
import { dropsOf, usePlinkoCopy } from "./plinko-copy";
import { plinkoChance, plinkoPayout, type PlinkoRisk } from "./plinko-rules";

/** The plinko bet as the slip and the receipt print it: the risk, and what an outer cup pays. */
export function usePlinkoSlip(room: GameRoom<PlinkoRisk>): SlipGame {
  const copy = usePlinkoCopy();
  const { t } = copy;
  const bps = room.houseEdgeBps ?? 0;
  const risk = room.bet;
  const outcome = outcomeOf("plinko", room.outcome);
  const drops = outcome ? dropsOf(outcome, bps) : [];
  const outer: Payout = (perRound, houseEdgeBps) => plinkoPayout(perRound, risk, 0, houseEdgeBps);

  return {
    id: "plinko",
    line: t("slip.game", { risk }),
    chance: plinkoChance(risk, bps),
    payout: outer,
    lines: [{ label: t("slip.outer"), payout: outer }],
    receipt: {
      line: t("slip.game", { risk: outcome?.risk ?? risk }),
      rolled:
        drops.length === 0 ? null : { text: copy.fellText(drops), print: copy.fellPrint(drops) }
    }
  };
}
