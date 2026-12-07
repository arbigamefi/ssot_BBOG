"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { getCasinoAccess } from "../../../app-shell/casino-access";
import { getAppChain } from "../../../app-shell/chain-registry";
import { RoomStrip } from "../../../features/casino/table-room/room-strip";
import { HistorySection } from "../../../features/liquidity/history-section";
import { LiquiditySlip } from "../../../features/liquidity/liquidity-slip";
import { PoolSection } from "../../../features/liquidity/pool-section";
import { ResultsSection } from "../../../features/liquidity/results-section";
import { RulesSection } from "../../../features/liquidity/rules-section";
import { SECTION_GRID } from "../../../features/liquidity/styles";
import { useLiquidityPool } from "../../../features/liquidity/useLiquidityPool";

/**
 * The liquidity page in Carbon copy: what a deposit earns, loses and how it leaves, beside the slip
 * that makes one; then where the pool's money is, what the games have made, and the pool's rules.
 */
export function LiquidityPageClient() {
  const t = useTranslations("liquidity");
  const answers = useTranslations("home.liquidity");
  const pool = useLiquidityPool();
  const { snapshot } = pool;
  const chainName = getAppChain(pool.chainId)?.name ?? String(pool.chainId);

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <RoomStrip
        access={getCasinoAccess(pool.chainId)}
        chainName={chainName}
        symbol={pool.symbol || "USDC"}
      />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-12 pb-section md:pt-16`}>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">{t("title")}</h1>
            <p className="mt-6 max-w-[32em] text-lede text-on-carbon-muted">
              {pool.release ? t("lede") : t("noRelease")}
            </p>
            {snapshot?.poolActive === false ? (
              <p role="status" className="mt-6 max-w-[36em]" data-testid="betting-inactive">
                {t(snapshot.totalBetsHeld === 0n ? "bettingNotStarted" : "bettingStopped")}
              </p>
            ) : null}
            {pool.release ? (
              <dl className="mt-10">
                {(["earn", "lose", "leave"] as const).map((key) => (
                  <div key={key} className="border-t border-rule-carbon py-5">
                    <dt className="text-lede font-semibold">{answers(`${key}.title`)}</dt>
                    <dd className="mt-1 max-w-[36em] text-on-carbon-muted">
                      {answers(`${key}.detail`)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
          {pool.release ? (
            <div className="w-full max-w-[460px] lg:col-span-5 lg:col-start-8 lg:justify-self-end">
              <LiquiditySlip pool={pool} />
            </div>
          ) : null}
        </div>
      </header>
      {pool.release ? (
        <>
          <PoolSection pool={pool} />
          <ResultsSection pool={pool} />
          <RulesSection />
          <HistorySection pool={pool} />
        </>
      ) : null}
    </div>
  );
}
