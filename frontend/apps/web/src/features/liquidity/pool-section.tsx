"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getExplorerAddressUrl } from "../../app-shell/chain-registry";
import { FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";
import { PrintedFigure } from "../receipt/printed-figure";
import { splitAmount } from "../receipt/receipt";
import { formatTokenAmount, shortHex } from "../assets/format";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import type { LiquidityPool } from "./useLiquidityPool";

/** Where the pool's money is, read at one block: three figures, then every balance behind them. */
export function PoolSection({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.pool");
  const common = useTranslations("liquidity");
  const locale = useLocale();
  const { snapshot, decimals, symbol } = pool;
  const figures = [
    ["capital", snapshot?.L],
    ["reserved", snapshot?.K],
    ["free", snapshot?.lpFreeCapital]
  ] as const;
  const balances = [
    ["stakes", snapshot?.P],
    ["payouts", snapshot?.R],
    ["betting", snapshot?.G],
    ["vaultCash", snapshot?.vaultCash],
    ["bankCash", snapshot?.bankCash],
    ["players", snapshot?.playerPayableTotal],
    ["protocol", snapshot?.protocolFeesPayable],
    ["rewards", snapshot?.externalPayablesTotal],
    ["vaultSurplus", snapshot?.vaultSurplus],
    ["bankSurplus", snapshot?.bankSurplus]
  ] as const;
  const contracts = [
    ["vault", snapshot?.vault],
    ["bank", snapshot?.bank],
    ["asset", pool.asset?.address]
  ] as const;

  return (
    <section aria-labelledby="liquidity-pool-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="liquidity-pool-title" className={HEADING}>
            {t("title", { symbol })}
          </h2>
          <p
            role={pool.snapshotFailed ? "alert" : undefined}
            className="mt-4 max-w-[34em] text-lede text-faded"
          >
            {pool.snapshotFailed
              ? common("notice.unavailable")
              : snapshot
                ? t("lede", { block: snapshot.updatedAtBlock.toLocaleString(locale) })
                : common("loading")}
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-x-columns gap-y-8 md:grid-cols-3 lg:col-span-12">
          {figures.map(([key, value]) => (
            <div key={key} className="border-t border-thermal pt-6">
              <dt className="font-semibold">{t(`${key}.title`)}</dt>
              <dd className="mt-2 text-price text-ink">
                {value == null ? (
                  "—"
                ) : (
                  <>
                    <PrintedFigure
                      value={{ ...splitAmount(value, decimals, Math.min(2, decimals)), sign: "" }}
                    />
                    <small className="ml-2 text-note font-semibold">{symbol}</small>
                  </>
                )}
              </dd>
              <dd className="mt-3 max-w-[30em] text-faded">{t(`${key}.detail`)}</dd>
            </div>
          ))}
        </dl>
        <details className="mt-10 lg:col-span-12">
          <summary className={`w-fit cursor-pointer text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
            {t("details")}
          </summary>
          <dl className="mt-6 border-b border-thermal">
            {balances.map(([key, value]) => (
              <div
                key={key}
                className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <dt>{t(`balances.${key}`)}</dt>
                <dd className="font-semibold tabular-nums">
                  {formatTokenAmount(value, decimals, symbol, 6)}
                </dd>
              </div>
            ))}
            {contracts.map(([key, address]) => {
              const href = getExplorerAddressUrl(pool.chainId, address);
              return (
                <div
                  key={key}
                  className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <dt>{t(`contracts.${key}`, { symbol })}</dt>
                  <dd className="font-semibold tabular-nums">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
                      >
                        {shortHex(address)}
                      </a>
                    ) : (
                      shortHex(address)
                    )}
                  </dd>
                </div>
              );
            })}
            <div className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <dt>{t("contracts.release")}</dt>
              <dd className="font-semibold tabular-nums">
                {shortHex(pool.release?.releaseDigest)}
              </dd>
            </div>
          </dl>
          <p className="mt-4 max-w-[46em] text-note text-faded">{t("surplusDetail")}</p>
        </details>
      </div>
    </section>
  );
}
