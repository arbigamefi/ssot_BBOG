"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import type { VaultProviderLedgerEntry } from "@ssot/ssot/sdk";

import { getExplorerTxUrl } from "../../app-shell/chain-registry";
import { FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";
import { formatTokenAmount, shortHex } from "../assets/format";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import type { LiquidityPool } from "./useLiquidityPool";

/** The connected wallet's deposits, withdrawals and NFT transfers in this pool. */
export function HistorySection({ pool }: { pool: LiquidityPool }) {
  const t = useTranslations("liquidity.history");
  const common = useTranslations("liquidity");
  const { ledger } = pool;
  if (!pool.connected) return null;
  return (
    <section aria-labelledby="liquidity-history-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="liquidity-history-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">{t("lede")}</p>
        </div>
        <div className="lg:col-span-12">
          {ledger.error ? <p role="alert">{common("notice.unavailable")}</p> : null}
          {ledger.isLoading ? (
            <p role="status" className="text-faded">
              {common("loading")}
            </p>
          ) : null}
          {!ledger.isLoading && !ledger.error && ledger.entries.length === 0 ? (
            <p className="text-faded">{t("empty")}</p>
          ) : null}
          {ledger.entries.length > 0 ? (
            <ul className="border-b border-thermal">
              {ledger.entries.map((entry) => (
                <HistoryRow key={entry.id} entry={entry} pool={pool} />
              ))}
            </ul>
          ) : null}
          {ledger.coverageComplete ? null : (
            <p className="mt-4 text-note text-faded">{t("incomplete")}</p>
          )}
          {ledger.hasNextPage ? (
            <button
              type="button"
              disabled={ledger.isFetchingNextPage}
              onClick={() => void ledger.fetchNextPage()}
              className={`mt-4 text-ink ${LINK} ${FOCUS_ON_PAPER}`}
            >
              {common(ledger.isFetchingNextPage ? "loadingMore" : "loadMore")}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function HistoryRow({
  entry,
  pool
}: {
  entry: VaultProviderLedgerEntry;
  pool: Pick<LiquidityPool, "chainId" | "decimals" | "symbol">;
}) {
  const t = useTranslations("liquidity.history");
  const href = getExplorerTxUrl(pool.chainId, entry.txHash);
  const who =
    entry.action === "deposit"
      ? t("who.deposit", { payer: shortHex(entry.payer), owner: shortHex(entry.owner) })
      : entry.action === "withdraw"
        ? t("who.withdraw", { receiver: shortHex(entry.owner) })
        : t("who.transfer", { from: shortHex(entry.from), to: shortHex(entry.to) });
  return (
    <li className="grid grid-cols-1 items-baseline gap-x-columns gap-y-1 border-t border-thermal py-4 lg:grid-cols-12">
      <p className="font-semibold lg:col-span-4">
        {t(`action.${entry.action}`, { id: entry.depositId.toString() })}
      </p>
      <p className="text-note text-faded lg:col-span-4">{who}</p>
      <p className="font-semibold tabular-nums lg:col-span-2 lg:text-right">
        {entry.action === "transfer"
          ? t("noCash")
          : formatTokenAmount(entry.assets, pool.decimals, pool.symbol, 6)}
      </p>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className={`text-ink lg:col-span-2 lg:justify-self-end ${LINK} ${FOCUS_ON_PAPER}`}
        >
          {t("view")}
        </a>
      ) : null}
    </li>
  );
}
