"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { SECTION_GRID } from "../../../../components/page-styles";
import { FOCUS_ON_PAPER, LINK } from "../../../../features/casino/table-room/styles";
import {
  BET_FILTERS,
  inBetFilter,
  isOpenBet,
  type BetFilter
} from "../../../../features/portfolio/bet-line";
import { BetList } from "../../../../features/portfolio/bet-list";
import { PortfolioHead, useChainName } from "../../../../features/portfolio/portfolio-head";
import { usePlayerBetLines } from "../../../../features/portfolio/usePlayerBetLines";
import { useSSOTSDK } from "../../../../ssot/sdk";

/** The most bets the index returns for one player. */
const LIMIT = 500;
const PAGE = 50;

/** The player's ledger: every bet of the connected wallet on this chain. */
export function PortfolioActivityPageClient() {
  const t = useTranslations("portfolio.bets");
  const chain = useChainName();
  const { sdk } = useSSOTSDK();
  return (
    <div className={`font-text text-body ${sdk?.account ? "bg-paper text-carbon" : "bg-carbon"}`}>
      <PortfolioHead title={t("title")} lede={t("lede", { chain })} connect={t("connect")} />
      {sdk?.account ? <Ledger key={sdk.account} /> : null}
    </div>
  );
}

function Ledger() {
  const t = useTranslations("portfolio.bets");
  const { lines, loading, failed } = usePlayerBetLines(LIMIT);
  const [filter, setFilter] = React.useState<BetFilter>("all");
  const [shown, setShown] = React.useState(PAGE);
  const filtered = lines.filter((line) => inBetFilter(line, filter));
  const open = lines.filter(isOpenBet).length;

  return (
    <section aria-label={t("title")} className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="lg:col-span-12">
          <div
            role="group"
            aria-label={t("filter.label")}
            className="mb-8 flex w-fit max-w-full flex-wrap gap-1 rounded-sheet border border-ink p-1"
          >
            {BET_FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={filter === item}
                onClick={() => {
                  setFilter(item);
                  setShown(PAGE);
                }}
                className="min-h-11 rounded-print px-3 font-semibold text-ink hover:not-aria-pressed:underline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink aria-pressed:bg-ink aria-pressed:text-paper"
              >
                {item === "open" && open > 0
                  ? t("filter.openCount", { count: open })
                  : t(`filter.${item}`)}
              </button>
            ))}
          </div>
          {failed ? (
            <p role="alert" className="mb-6 max-w-[46em] border-l-2 border-ink pl-4">
              {t("failed")}
            </p>
          ) : null}
          {filtered.length > 0 ? (
            <BetList lines={filtered.slice(0, shown)} />
          ) : loading ? (
            <p role="status" className="text-faded">
              {t("loading")}
            </p>
          ) : lines.length > 0 ? (
            <p>{t("emptyFilter")}</p>
          ) : failed ? null : (
            <p>
              {t("empty")}{" "}
              <Link href="/casino" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
                {t("play")}
              </Link>
            </p>
          )}
          {filtered.length > shown ? (
            <button
              type="button"
              onClick={() => setShown(shown + PAGE)}
              className={`mt-6 text-ink ${LINK} ${FOCUS_ON_PAPER}`}
            >
              {t("more")}
            </button>
          ) : lines.length >= LIMIT ? (
            <p className="mt-6 text-note text-faded">{t("newest", { count: LIMIT })}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
