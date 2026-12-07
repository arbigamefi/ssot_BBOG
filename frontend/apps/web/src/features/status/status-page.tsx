"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getCasinoAccess } from "../../app-shell/casino-access";
import { getAppChain } from "../../app-shell/chain-registry";
import { HEADING, SECTION_GRID } from "../../components/page-styles";
import type { HealthzSnapshot } from "../../server/healthz";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { RoomStrip } from "../casino/table-room/room-strip";
import { DIVIDER, FOCUS_ON_PAPER, LINE_BUTTON, LINK } from "../casino/table-room/styles";
import { GovernanceQueue } from "../governance/governance-queue";
import { ContractsSection } from "./contracts-section";
import { CHECKS, useSystemStatus } from "./useSystemStatus";

/**
 * The status page in Carbon copy: whether things work, in one sentence and on a printed slip; what
 * each check means for a bet; then the contracts and the changes waiting in the timelock. It never
 * shows a check's own message, which is written for operators.
 */
export function StatusPage() {
  const t = useTranslations("status");
  const { chainId, release } = useRelease();
  const status = useSystemStatus();
  const chainName = getAppChain(chainId)?.name ?? String(chainId);
  // A failed refresh keeps the last answer in `data`; it no longer says what works now.
  const snapshot = status.isError ? undefined : status.data;

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <RoomStrip
        access={getCasinoAccess(chainId)}
        chainName={chainName}
        symbol={release?.pools[0]?.symbol ?? "USDC"}
      />
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-12 pb-section md:pt-16`}>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">{t("title")}</h1>
            <p
              role={status.isError ? "alert" : "status"}
              data-testid="status-verdict"
              className="mt-6 max-w-[32em] text-lede"
            >
              {status.isError
                ? t("verdict.unreadable")
                : !snapshot
                  ? t("verdict.loading")
                  : t(`verdict.${snapshot.status}`, { chain: chainName })}
            </p>
            <p className="mt-4 max-w-[36em] text-on-carbon-muted">{t("lede")}</p>
          </div>
          <div className="w-full max-w-[460px] lg:col-span-5 lg:col-start-8 lg:justify-self-end">
            <StatusSlip
              chainName={chainName}
              snapshot={snapshot}
              loading={status.isPending}
              busy={status.isFetching}
              refresh={() => void status.refetch()}
            />
          </div>
        </div>
      </header>

      <section aria-labelledby="status-checks-title" className="bg-paper py-section text-carbon">
        <div className={SECTION_GRID}>
          <h2 id="status-checks-title" className={`mb-head lg:col-span-8 ${HEADING}`}>
            {t("checks.title")}
          </h2>
          <dl className="border-b border-thermal lg:col-span-12">
            {CHECKS.map((key) => (
              <div
                key={key}
                className="grid grid-cols-1 gap-x-columns gap-y-2 border-t border-thermal py-6 lg:grid-cols-12"
              >
                <dt className="text-lede font-semibold lg:col-span-4">
                  {t(`checks.${key}.title`)}
                </dt>
                <dd className="max-w-[46em] text-faded lg:col-span-8">
                  <CheckDetail check={key} snapshot={snapshot} />
                </dd>
              </div>
            ))}
          </dl>
          <a
            href={`/api/healthz?chainId=${chainId}`}
            className={`mt-6 justify-self-start text-ink lg:col-span-12 ${LINK} ${FOCUS_ON_PAPER}`}
          >
            {t("checks.data")}
          </a>
        </div>
      </section>

      {release ? (
        <>
          <ContractsSection release={release} chainId={chainId} />
          <div id="changes" className="scroll-mt-6 bg-carbon py-section text-paper">
            <div className={SECTION_GRID}>
              <div className="lg:col-span-12">
                <GovernanceQueue heading="h2" />
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** The last check, printed. */
function StatusSlip({
  chainName,
  snapshot,
  loading,
  busy,
  refresh
}: {
  chainName: string;
  snapshot?: HealthzSnapshot;
  loading: boolean;
  busy: boolean;
  refresh: () => void;
}) {
  const t = useTranslations("status");
  const locale = useLocale();
  const value = (key: (typeof CHECKS)[number]) =>
    snapshot
      ? t(`state.${snapshot.checks[key].status}`)
      : t(loading ? "state.loading" : "state.unknown");
  return (
    <article
      aria-label={t("slip.label")}
      data-testid="status-slip"
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{chainName}</span>
      </header>
      <dl className="mt-4">
        {CHECKS.map((key) => (
          <div key={key} className="flex items-baseline gap-2 py-1">
            <dt>{t(`checks.${key}.title`)}</dt>
            <span aria-hidden="true" className="print-leader" />
            <dd className="text-right font-semibold">{value(key)}</dd>
          </div>
        ))}
      </dl>
      <hr className={DIVIDER} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-note text-faded">
          {snapshot
            ? t("slip.checked", {
                time: new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeStyle: "medium",
                  timeZone: "UTC"
                }).format(new Date(snapshot.generatedAt))
              })
            : t("slip.notChecked")}
        </p>
        <button type="button" disabled={busy} onClick={refresh} className={LINE_BUTTON}>
          {t("slip.refresh")}
        </button>
      </div>
    </article>
  );
}

function CheckDetail({
  check,
  snapshot
}: {
  check: (typeof CHECKS)[number];
  snapshot?: HealthzSnapshot;
}) {
  const t = useTranslations("status.checks");
  const locale = useLocale();
  if (!snapshot) return t(`${check}.about`);
  if (check !== "keeper") return t(`${check}.${snapshot.checks[check].status}`);
  const { status, ageMs } = snapshot.checks.keeper;
  return t(`keeper.${status}`, { age: ageMs == null ? "" : ago(ageMs, locale) });
}

/** How long ago in words, in the largest whole unit: 12 seconds ago, 3 minutes ago. */
export function ago(milliseconds: number, locale: string) {
  const seconds = Math.round(milliseconds / 1000);
  const [unit, size] =
    seconds < 60
      ? (["second", 1] as const)
      : seconds < 3_600
        ? (["minute", 60] as const)
        : (["hour", 3_600] as const);
  return new Intl.RelativeTimeFormat(locale).format(-Math.round(seconds / size), unit);
}
