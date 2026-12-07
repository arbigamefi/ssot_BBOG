"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Address } from "@ssot/ssot/sdk";

import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { useSSOTSDK } from "../../ssot/sdk";
import { FOCUS_ON_PAPER, LINE_BUTTON, LINK } from "../casino/table-room/styles";
import { useChainName } from "../portfolio/portfolio-head";
import { useClaims, type PoolClaims } from "../portfolio/useClaims";
import { PrintedFigure } from "../receipt/printed-figure";
import { exactAmount, shortId, splitAmount } from "../receipt/receipt";
import { useLockedRewards, useRewardTerms } from "./useRewards";

/** What the wallet's rewards come to: claimable now, vesting and locked, for each pool. */
export function EarnedSection({ players }: { players: readonly Address[] }) {
  const t = useTranslations("rewards.earned");
  const errors = useTranslations("app.txErrors");
  const { pools } = useClaims();
  return (
    <section aria-labelledby="rewards-earned-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <h2 id="rewards-earned-title" className={`mb-head lg:col-span-8 ${HEADING}`}>
          {t("title")}
        </h2>
        {pools.some((pool) => pool.rewards.failed) ? (
          <p role="alert" className="mb-6 max-w-[46em] border-l-2 border-ink pl-4 lg:col-span-12">
            {errors("readFailed")}
          </p>
        ) : null}
        <div className="grid gap-y-10 lg:col-span-12">
          {pools.map((pool) => (
            <div key={pool.poolId}>
              <Figures pool={pool} />
              {pool.locked ? (
                <LockedPlayers pool={pool} locked={pool.locked} players={players} />
              ) : null}
            </div>
          ))}
        </div>
        <p className="mt-8 lg:col-span-12">
          <Link href="/portfolio/claims" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
            {t("claim")}
          </Link>
        </p>
      </div>
    </section>
  );
}

function Figures({ pool }: { pool: PoolClaims }) {
  const t = useTranslations("rewards.earned");
  const figures = [
    { key: "claimable", value: pool.rewards.value, detail: t("claimable.detail") },
    {
      key: "vesting",
      value: pool.vesting,
      detail: pool.releasable
        ? t("vesting.ready", {
            amount: `${exactAmount(pool.releasable, pool.decimals)} ${pool.symbol}`
          })
        : t("vesting.detail")
    },
    { key: "locked", value: pool.locked, detail: t("locked.detail") }
  ] as const;
  return (
    <dl className="grid grid-cols-1 gap-x-columns gap-y-8 md:grid-cols-3">
      {figures.map(({ key, value, detail }) => (
        <div key={key} className="border-t border-thermal pt-6">
          <dt className="font-semibold">{t(`${key}.title`)}</dt>
          <dd className="mt-2 text-price text-ink">
            {value == null ? (
              "—"
            ) : (
              <>
                <PrintedFigure
                  value={{
                    ...splitAmount(value, pool.decimals, Math.min(2, pool.decimals)),
                    sign: ""
                  }}
                />{" "}
                <small className="ml-1 text-note font-semibold">{pool.symbol}</small>
              </>
            )}
          </dd>
          <dd className="mt-3 max-w-[30em] text-faded">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Locked rewards, one referred player to a row: unlocked by a transaction once they bet enough. */
function LockedPlayers({
  pool,
  locked,
  players
}: {
  pool: PoolClaims;
  locked: bigint;
  players: readonly Address[];
}) {
  const t = useTranslations("rewards.earned.players");
  const errors = useTranslations("app.txErrors");
  const action = useTranslations("casino.table.action");
  const { readOnly } = useRelease();
  const { wrongNetwork, switchNetwork } = useSSOTSDK();
  const chain = useChainName();
  const terms = useRewardTerms(pool.poolId);
  const threshold = terms.data?.unlockTurnover;
  const { rows, loading, failed, sending, unlock } = useLockedRewards(pool.poolId, players, locked);
  const money = (value: bigint) => `${exactAmount(value, pool.decimals)} ${pool.symbol}`;
  const listed = rows.reduce((sum, row) => sum + row.locked, 0n);
  return (
    <div className="mt-10">
      <h3 className="text-lede font-semibold">{t("title")}</h3>
      {failed ? (
        <p role="alert" className="mt-2">
          {errors("readFailed")}
        </p>
      ) : loading ? (
        <p role="status" className="mt-2 text-faded">
          {t("loading")}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="mt-4 border-b border-thermal">
          {rows.map((row) => {
            const ready = threshold != null && row.turnover >= threshold;
            return (
              <li
                key={row.player}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-thermal py-4"
              >
                <span>
                  <span className="block font-semibold text-ink tabular-nums">
                    {shortId(row.player)}
                  </span>
                  <span className="block text-note text-faded tabular-nums">
                    {threshold == null || ready
                      ? t("bet", { amount: money(row.turnover) })
                      : t("progress", { amount: money(row.turnover), needed: money(threshold) })}
                  </span>
                </span>
                <span className="ml-auto flex items-center gap-4">
                  <span className="font-semibold tabular-nums">{money(row.locked)}</span>
                  {!ready ? null : wrongNetwork && !readOnly ? (
                    <button type="button" onClick={switchNetwork} className={LINE_BUTTON}>
                      {action("switchNetwork", { chain })}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(readOnly || sending)}
                      aria-label={t("unlockAmount", { amount: money(row.locked) })}
                      onClick={() => void unlock(row.player, money(row.locked))}
                      className={LINE_BUTTON}
                    >
                      {t(sending ? "unlocking" : "unlock")}
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!loading && !failed && listed < locked ? (
        <p className="mt-3 max-w-[46em] text-note text-faded">
          {t("rest", { amount: money(locked - listed) })}
        </p>
      ) : null}
    </div>
  );
}
