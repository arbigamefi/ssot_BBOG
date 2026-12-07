"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { getCasinoAccess } from "../../app-shell/casino-access";
import { getAppChain } from "../../app-shell/chain-registry";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import { formatAgo } from "../../i18n/format";
import type { KeeperHealthSnapshot } from "../../server/ops/keeper-health";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { RoomStrip } from "../casino/table-room/room-strip";
import { DIVIDER, FOCUS_ON_CARBON, LINE_BUTTON, LINK } from "../casino/table-room/styles";
import { useOpsGovernance } from "../governance/useGovernance";
import { useSystemStatus } from "../status/useSystemStatus";
import { needsAttention } from "./attention";
import { GovernanceRecord } from "./governance-record";
import { KeeperSection, PoolsSection, ScansSection } from "./keeper-sections";
import { useKeeperHealth } from "./useKeeperHealth";

/**
 * The operator's page in Carbon copy (docs/design/04-page-blueprints.md §11): what needs a person
 * now, in words, beside the keeper's report; then the keeper, the house pools and its scans on
 * paper; then everything governance ever scheduled. Contracts are on the status page.
 */
export function OpsPage() {
  const t = useTranslations("ops");
  const locale = useLocale();
  const { chainId, release } = useRelease();
  const keeper = useKeeperHealth();
  const health = useSystemStatus();
  const governance = useOpsGovernance();
  const chainName = getAppChain(chainId)?.name ?? String(chainId);
  const symbol = release?.pools[0]?.symbol ?? "USDC";

  // A failed refresh keeps the last answer in `data`; it no longer says what is true now.
  const snapshot = keeper.isError ? undefined : keeper.data;
  const loading = keeper.isPending || health.isPending || governance.isPending;
  const items = needsAttention(
    {
      keeper: keeper.isError ? null : keeper.data,
      health: health.isError ? null : health.data,
      governance: governance.isError ? null : governance.data
    },
    {
      now: Date.now(),
      ago: (ms) => formatAgo(ms, locale),
      symbolOf: (bank) =>
        release?.pools.find((pool) => pool.bank.toLowerCase() === bank.toLowerCase())?.symbol ??
        symbol
    }
  );

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <RoomStrip access={getCasinoAccess(chainId)} chainName={chainName} symbol={symbol} />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-12 pb-section md:pt-16`}>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">{t("title")}</h1>
            <div
              role={items.length > 0 ? "alert" : "status"}
              data-testid="ops-verdict"
              className="mt-6 max-w-[32em]"
            >
              <p className="text-lede">
                {items.length > 0
                  ? t("verdict.attention", { count: items.length })
                  : t(loading ? "verdict.loading" : "verdict.clear")}
              </p>
              {items.length > 0 ? (
                <ul className="mt-4 list-disc space-y-2 pl-5">
                  {items.map(({ key, values }, index) => (
                    <li key={`${key}:${index}`}>{t(`attention.${key}`, values)}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            <p className="mt-6 max-w-[36em] text-on-carbon-muted">
              {t.rich("lede", {
                chain: chainName,
                status: (text) => (
                  <Link href="/status" className={`text-paper ${LINK} ${FOCUS_ON_CARBON}`}>
                    {text}
                  </Link>
                )
              })}
            </p>
          </div>
          <div className="w-full max-w-[460px] lg:col-span-5 lg:col-start-8 lg:justify-self-end">
            <KeeperSlip
              chainName={chainName}
              snapshot={snapshot}
              busy={keeper.isFetching || health.isFetching || governance.isFetching}
              refresh={() => {
                void keeper.refetch();
                void health.refetch();
                void governance.refetch();
              }}
            />
          </div>
        </div>
      </header>

      {snapshot ? (
        <div className="bg-paper pt-section text-carbon">
          <KeeperSection snapshot={snapshot} chainId={chainId} />
          {release && snapshot.pools?.length ? (
            <PoolsSection pools={snapshot.pools} release={release} chainId={chainId} />
          ) : null}
          <ScansSection snapshot={snapshot} />
        </div>
      ) : null}

      <div className="bg-carbon py-section text-paper">
        <div className={SECTION_GRID}>
          <section aria-labelledby="ops-governance-title" className="lg:col-span-12">
            <h2 id="ops-governance-title" className={HEADING}>
              {t("governance.title")}
            </h2>
            <GovernanceRecord read={governance} />
          </section>
        </div>
      </div>
    </div>
  );
}

/** The keeper's last report, printed. */
function KeeperSlip({
  chainName,
  snapshot,
  busy,
  refresh
}: {
  chainName: string;
  snapshot?: KeeperHealthSnapshot;
  busy: boolean;
  refresh: () => void;
}) {
  const t = useTranslations("ops");
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const reported = snapshot ? Date.parse(snapshot.updatedAt) : Number.NaN;
  const rows = [
    ["keeper", snapshot ? t(`state.${snapshot.status}`) : t("state.unknown")],
    ["queue", snapshot ? number.format(snapshot.queueDepth) : "—"],
    ["block", snapshot?.lastScannedBlock ? number.format(BigInt(snapshot.lastScannedBlock)) : "—"]
  ] as const;
  return (
    <article
      aria-label={t("slip.label")}
      data-testid="ops-slip"
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{chainName}</span>
      </header>
      <dl className="mt-4">
        {rows.map(([key, value]) => (
          <div key={key} className="flex items-baseline gap-2 py-1">
            <dt>{t(`slip.${key}`)}</dt>
            <span aria-hidden="true" className="print-leader" />
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <hr className={DIVIDER} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-note text-faded">
          {Number.isNaN(reported)
            ? t("slip.notReported")
            : t("slip.reported", {
                age: formatAgo(Math.max(0, Date.now() - reported), locale)
              })}
        </p>
        <button type="button" disabled={busy} onClick={refresh} className={LINE_BUTTON}>
          {t("slip.refresh")}
        </button>
      </div>
    </article>
  );
}
