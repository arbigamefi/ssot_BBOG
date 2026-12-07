"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import type { AffiliateBetsResponse, RecentBetRow } from "../betting/recent-bets";
import { FOCUS_ON_PAPER } from "../casino/table-room/styles";
import { useGameName } from "../casino/use-game-name";
import { betLine, isOpenBet, type BetStatus } from "../portfolio/bet-line";
import { useLocalTime } from "../portfolio/portfolio-head";
import { PrintedFigure } from "../receipt/printed-figure";
import { exactAmount, shortId, splitAmount } from "../receipt/receipt";

const SHOWN = 10;
const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-columns gap-y-1 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-baseline";

/** The bets of the players this wallet referred: how many, how much, and the newest. */
export function ReferredSection({
  data,
  loading
}: {
  data?: AffiliateBetsResponse;
  loading: boolean;
}) {
  const t = useTranslations("rewards.referred");
  const { release } = useRelease();
  const rows = data?.rows ?? [];
  // The index answers without totals when it could not be read; that is not "no bets".
  const stats = data?.stats;
  // Totals of different assets do not add up to one figure.
  const asset = release?.assets.length === 1 ? release.assets[0] : undefined;
  const turnover =
    stats && asset
      ? { ...splitAmount(BigInt(stats.turnover), asset.decimals, 2), sign: "" as const }
      : undefined;
  return (
    <section aria-labelledby="rewards-referred-title" className="bg-paper text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="rewards-referred-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">{t("lede")}</p>
        </div>
        {stats && stats.betCount > 0 ? (
          <dl className="mb-10 grid grid-cols-1 gap-x-columns gap-y-8 md:grid-cols-3 lg:col-span-12">
            <div className="border-t border-thermal pt-6">
              <dt className="font-semibold">{t("bets")}</dt>
              <dd className="mt-2 text-price text-ink">
                <PrintedFigure value={{ ...splitAmount(BigInt(stats.betCount), 0, 0), sign: "" }} />
              </dd>
            </div>
            {turnover ? (
              <div className="border-t border-thermal pt-6">
                <dt className="font-semibold">{t("turnover")}</dt>
                <dd className="mt-2 text-price text-ink">
                  <PrintedFigure value={turnover} />{" "}
                  <small className="ml-1 text-note font-semibold">{asset!.symbol}</small>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <div className="lg:col-span-12">
          {rows.length > 0 ? (
            <BetRows rows={rows.slice(0, SHOWN)} />
          ) : loading ? (
            <p role="status" className="text-faded">
              {t("loading")}
            </p>
          ) : stats ? (
            <p>{t("empty")}</p>
          ) : (
            <p role="alert" className="max-w-[46em] border-l-2 border-ink pl-4">
              {t("failed")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Another player's result is not this page's business: their bet is open, settled or returned. */
function publicStatus(status: BetStatus): BetStatus {
  return status === "won" || status === "lost" || status === "even" ? "settled" : status;
}

function BetRows({ rows }: { rows: readonly RecentBetRow[] }) {
  const t = useTranslations("rewards.referred");
  const bets = useTranslations("portfolio.bets");
  const time = useLocalTime(useLocale());
  const gameName = useGameName();
  const { release } = useRelease();
  return (
    <>
      <div aria-hidden="true" className={`${ROW} pb-3 text-note text-faded max-md:hidden`}>
        <span>{bets("columns.bet")}</span>
        <span>{t("player")}</span>
        <span className="text-right">{bets("columns.stake")}</span>
        <span className="text-right">{bets("columns.status")}</span>
      </div>
      <ul className="border-b border-thermal">
        {rows.map((row) => {
          const line = betLine(row, release);
          const name = gameName(line.game) ?? bets("aGame");
          return (
            <li key={line.key} className={`${ROW} border-t border-thermal py-4`}>
              <span>
                {isOpenBet(line) ? (
                  <span className="block font-semibold text-ink">{name}</span>
                ) : (
                  <Link
                    href={line.href}
                    className={`block font-semibold text-ink decoration-1 underline-offset-4 hover:underline ${FOCUS_ON_PAPER}`}
                  >
                    {name}
                  </Link>
                )}
                <span className="block text-note text-faded">
                  {bets("bet", { id: line.betId, time: time(line.at) })}
                </span>
              </span>
              <span className="tabular-nums max-md:order-3 max-md:text-note max-md:text-faded">
                <span className="md:sr-only">{t("player")} </span>
                {row.player ? shortId(row.player) : "—"}
              </span>
              <span className="text-right font-semibold tabular-nums max-md:order-2">
                <span className="sr-only">{bets("columns.stake")} </span>
                {line.stake == null
                  ? "—"
                  : `${exactAmount(line.stake, line.decimals)} ${line.symbol}`}
              </span>
              <span className="text-right max-md:order-4 max-md:text-note">
                {bets(`status.${publicStatus(line.status)}`)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
