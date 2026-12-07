"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { useCasinoTimeseries } from "../casino/useCasinoStats";
import { FOCUS_ON_PAPER } from "../casino/table-room/styles";
import { PrintedFigure } from "../receipt/printed-figure";
import { splitAmount } from "../receipt/receipt";
import { formatTokenAmount } from "../assets/format";
import { ResultsChart, type ResultsDay } from "./results-chart";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import type { LiquidityPool } from "./useLiquidityPool";

function formatHoldPercent(grossRevenue: bigint, turnover: bigint): string | null {
  if (turnover === 0n) return null;
  const bps = Number((grossRevenue * 10000n) / turnover) / 100;
  return `${bps.toFixed(2)}%`;
}

const WINDOWS = [7, 30, 90] as const;

/**
 * What the games have made for the whole pool. The totals are the Bank's lifetime counters; the
 * chart is the bet index's daily series, which the chain does not keep.
 */
export function ResultsSection({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.results");
  const locale = useLocale();
  const { snapshot, decimals, symbol } = pool;
  const [days, setDays] = React.useState<number>(30);
  const turnover = snapshot?.totalTurnover ?? 0n;
  const payouts = snapshot?.totalPayoutGross ?? 0n;
  const active = turnover > 0n;
  const series = useCasinoTimeseries({
    asset: pool.asset?.address,
    days,
    enabled: Boolean(pool.asset) && active && !pool.sharesAsset
  });
  const points = React.useMemo<ResultsDay[]>(() => {
    if (series.data?.source !== "postgres") return [];
    let total = 0n;
    return series.data.points.map((point) => {
      const staked = BigInt(point.turnover || "0");
      // Gross winnings, as in the Bank's lifetime counters; net payouts are on another fee basis.
      const result = staked - BigInt(point.payoutGross || "0");
      total += result;
      return { date: point.date, staked, result, total };
    });
  }, [series.data]);

  if (!snapshot) return null;
  const money = (value: bigint) => formatTokenAmount(value, decimals, symbol, 2);
  const rows: Array<[string, string]> = [
    ["staked", money(turnover)],
    ["paid", money(payouts)],
    ["hold", formatHoldPercent(turnover - payouts, turnover) ?? "—"],
    ["bets", snapshot.totalBetsHeld.toLocaleString(locale)]
  ];

  return (
    <section aria-labelledby="liquidity-results-title" className="bg-paper pb-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="liquidity-results-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">{t(active ? "lede" : "empty")}</p>
        </div>
        {active ? (
          <>
            <div className="border-t border-thermal pt-6 lg:col-span-5">
              <p className="font-semibold">{t("gross")}</p>
              <p className="mt-2 text-total text-ink">
                <PrintedFigure
                  value={splitAmount(turnover - payouts, decimals, Math.min(2, decimals))}
                />
                <small className="ml-2 text-note font-semibold">{symbol}</small>
              </p>
              <dl className="mt-6">
                {rows.map(([key, value]) => (
                  <div key={key} className="flex items-baseline gap-2 py-1">
                    <dt>{t(key)}</dt>
                    <dd className="contents">
                      <span aria-hidden="true" className="print-leader" />
                      <span className="text-right font-semibold tabular-nums">{value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="mt-10 border-t border-thermal pt-6 lg:col-span-7 lg:mt-0">
              {pool.sharesAsset ? (
                <p className="text-faded">{t("shared")}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <p className="font-semibold">{t("chart")}</p>
                    <div role="group" aria-label={t("window")} className="flex gap-4 text-note">
                      {WINDOWS.map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={days === value}
                          onClick={() => setDays(value)}
                          className={`min-h-10 text-ink decoration-1 underline-offset-4 hover:underline aria-pressed:font-semibold aria-pressed:underline ${FOCUS_ON_PAPER}`}
                        >
                          {t("days", { count: value })}
                        </button>
                      ))}
                    </div>
                  </div>
                  {points.length > 0 ? (
                    <ResultsChart
                      points={points}
                      decimals={decimals}
                      symbol={symbol}
                      label={t("chart")}
                    />
                  ) : (
                    <p role="status" className="mt-4 text-faded">
                      {t(
                        series.isPending
                          ? "loading"
                          : series.data?.source === "postgres"
                            ? "quiet"
                            : "noChart"
                      )}
                    </p>
                  )}
                </>
              )}
            </div>
            <p className="mt-8 max-w-[46em] text-note text-faded lg:col-span-12">{t("note")}</p>
          </>
        ) : null}
      </div>
    </section>
  );
}
