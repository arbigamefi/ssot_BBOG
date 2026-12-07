"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { FOCUS_ON_PAPER } from "../../components/styles";
import { TicketStub } from "../../components/ticket-stub";
import { useGameName } from "../casino/use-game-name";
import { exactAmount, figureDigits, splitAmount } from "../../lib/amount";
import { isOpenBet, type BetLine } from "./bet-line";
import { useLocalTime } from "./portfolio-head";

const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-columns gap-y-1 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] md:items-baseline";

/** The net result exactly and with its sign; a dash while it is not known. */
function netLabel(line: BetLine) {
  if (line.net == null) return "—";
  const { sign } = splitAmount(line.net, line.decimals, 0);
  return `${sign}${exactAmount(line.net, line.decimals)} ${line.symbol}`;
}

function stakeLabel(line: BetLine) {
  return line.stake == null ? "—" : `${exactAmount(line.stake, line.decimals)} ${line.symbol}`;
}

/** The player's bets, one to a row. The whole row opens the receipt, or the bet while it is open. */
export function BetList({ lines }: { lines: readonly BetLine[] }) {
  const t = useTranslations("portfolio.bets");
  const time = useLocalTime(useLocale());
  const gameName = useGameName();
  return (
    <>
      <div aria-hidden="true" className={`${ROW} pb-3 text-note text-faded max-md:hidden`}>
        <span>{t("columns.bet")}</span>
        <span className="text-right">{t("columns.stake")}</span>
        <span className="text-right">{t("columns.net")}</span>
        <span className="text-right">{t("columns.status")}</span>
      </div>
      <ul className="border-b border-thermal">
        {lines.map((line) => (
          <li key={line.key} className="border-t border-thermal">
            <Link href={line.href} className={`group ${ROW} py-4 ${FOCUS_ON_PAPER}`}>
              <span>
                <span className="block font-semibold text-ink decoration-1 underline-offset-4 group-hover:underline">
                  {gameName(line.game) ?? t("aGame")}
                </span>
                <span className="block text-note text-faded">
                  {t("bet", { id: line.betId, time: time(line.at) })}
                </span>
              </span>
              <span className="tabular-nums max-md:order-3 max-md:text-note max-md:text-faded md:text-right">
                <span className="md:sr-only">{t("columns.stake")} </span>
                {stakeLabel(line)}
              </span>
              <span
                className={`text-right font-semibold tabular-nums max-md:order-2 ${
                  line.status === "won" ? "text-ink" : "text-faded"
                }`}
              >
                <span className="sr-only">{t("columns.net")} </span>
                {netLabel(line)}
              </span>
              <span className="text-right max-md:order-4 max-md:text-note">
                {t(`status.${line.status}`)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The newest bets as ticket stubs, each with its net result, or its stake while it is open. */
export function BetStubs({ lines }: { lines: readonly BetLine[] }) {
  const t = useTranslations("portfolio.bets");
  const time = useLocalTime(useLocale());
  const gameName = useGameName();
  return (
    <ul className="grid grid-cols-1 gap-x-columns gap-y-5 lg:grid-cols-2">
      {lines.map((line) => {
        const figure = isOpenBet(line) ? line.stake : line.net;
        const value =
          figure == null
            ? null
            : splitAmount(figure, line.decimals, figureDigits(figure, line.decimals));
        return (
          <li key={line.key}>
            <TicketStub
              href={line.href}
              title={gameName(line.game) ?? t("aGame")}
              detail={t("bet", { id: line.betId, time: time(line.at) })}
              label={t(`status.${line.status}`)}
              value={
                value
                  ? { ...value, sign: isOpenBet(line) ? "" : value.sign }
                  : { sign: "", whole: "—", fraction: "" }
              }
              figure="amount"
            />
          </li>
        );
      })}
    </ul>
  );
}
