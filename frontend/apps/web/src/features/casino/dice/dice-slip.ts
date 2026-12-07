"use client";

import { useLocale, useTranslations } from "next-intl";

import { outcomeOf } from "../room/outcome";
import type { GameRoom } from "../room/use-game-room";
import { formatList } from "../../receipt/outcome";
import type { SlipGame } from "../table/slip-parts";
import { dicePayout, diceWinRange, diceWins, type DiceBet } from "./dice-rules";

/** The dice bet as the slip and the receipt print it. */
export function useDiceSlip(room: GameRoom<DiceBet>): SlipGame {
  const t = useTranslations("casino.dice");
  const locale = useLocale();
  const outcome = outcomeOf("dice", room.outcome);
  const { direction, line } = room.bet;
  const wins = diceWins(direction, line);
  const [from, to] = diceWinRange(direction, line);
  const [rFrom, rTo] = diceWinRange(outcome?.direction ?? direction, outcome?.target ?? line);
  const rolls = outcome?.rolls ?? [];
  const won = rolls.filter((roll) => roll.won).length;
  const rolled =
    rolls.length === 0
      ? null
      : rolls.length > 1
        ? t("receipt.rolledRounds", {
            rolls: formatList(
              locale,
              rolls.map((roll) => roll.value)
            ),
            won,
            count: rolls.length
          })
        : t("receipt.rolled", { rolls: String(rolls[0]!.value) });
  return {
    id: "dice",
    line: t("slip.game", { from, to }),
    chance: String(wins),
    payout: (perRound, bps) => dicePayout(perRound, wins, bps),
    receipt: {
      line: t("slip.game", { from: rFrom, to: rTo }),
      rolled: rolled ? { text: rolled } : null
    }
  };
}
