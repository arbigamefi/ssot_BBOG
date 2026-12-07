"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getExplorerTxUrl } from "../../app-shell/chain-registry";
import { HEADING } from "../../components/page-styles";
import { formatLocalDateTime } from "../../i18n/format";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { formatUnits } from "../betting/model/units";
import { describeGovernanceCall, shortAddress } from "./describe";
import type { GovernanceOperationView } from "./types";
import { groupOperations, useGovernanceQueue } from "./useGovernance";

/**
 * For liquidity providers: every change waiting in the 72-hour timelock or ready to execute, so one
 * who disagrees can withdraw an unlocked deposit first (ADR-0037 §2, §3). It sits on carbon, under
 * a section's heading or, with `heading="h2"`, as a section of its own.
 */
export function GovernanceQueue({ heading: Heading = "h3" }: { heading?: "h2" | "h3" }) {
  const t = useTranslations("governance.queue");
  const locale = useLocale();
  const { release, chainId } = useRelease();
  const queue = useGovernanceQueue();
  const data = queue.data;
  const unavailable = queue.isError || data?.source === "unavailable";
  const groups = data && !unavailable ? groupOperations(data.operations) : [];
  const now = Date.now();

  return (
    <section aria-labelledby="governance-queue-title" data-testid="governance-queue">
      <Heading
        id="governance-queue-title"
        className={Heading === "h2" ? HEADING : "text-lede font-semibold"}
      >
        {t("title")}
      </Heading>
      <p className={`max-w-[46em] text-on-carbon-muted ${Heading === "h2" ? "mt-4" : "mt-2"}`}>
        {t("explainer")}
      </p>
      <div className="mt-6">
        {queue.isPending ? (
          <p role="status" className="text-on-carbon-muted">
            {t("loading")}
          </p>
        ) : unavailable ? (
          <p role="alert">{t("unavailable")}</p>
        ) : (
          <>
            {data?.coverage.stale ? (
              <p role="status">
                {data.coverage.indexedThroughAt
                  ? t("stale", {
                      time: formatLocalDateTime(data.coverage.indexedThroughAt / 1000, locale)
                    })
                  : t("staleUnknown")}
              </p>
            ) : null}
            {groups.length === 0 && !data?.coverage.stale ? (
              <p className="font-semibold">{t("empty")}</p>
            ) : null}
            {groups.length > 0 ? (
              <ul className="mt-6 border-b border-rule-carbon">
                {groups.map((group) => {
                  const first = group.calls[0]!;
                  const ready = first.readyAt * 1000 <= now;
                  const txHref = getExplorerTxUrl(chainId, first.scheduledTxHash);
                  return (
                    <li
                      key={group.operationId}
                      className="grid grid-cols-1 gap-x-columns gap-y-2 border-t border-rule-carbon py-6 lg:grid-cols-12"
                    >
                      <div className="lg:col-span-4">
                        <p className="font-semibold">
                          {ready
                            ? t("ready")
                            : t("executableFrom", {
                                time: formatLocalDateTime(first.readyAt, locale)
                              })}
                        </p>
                        {txHref ? (
                          <a
                            href={txHref}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="text-note text-on-carbon-muted underline decoration-1 underline-offset-4 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-paper"
                          >
                            {t("scheduledTx", { tx: shortAddress(first.scheduledTxHash) })}
                          </a>
                        ) : null}
                      </div>
                      <ul className="grid gap-2 lg:col-span-8">
                        {group.calls.map((operation) => (
                          <GovernanceCallLine
                            key={`${operation.operationId}:${operation.index}`}
                            operation={operation}
                            release={release}
                            locale={locale}
                          />
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}

/** One call in words. It takes its colours from where it stands: carbon here, the ops page there. */
export function GovernanceCallLine({
  operation,
  release,
  locale
}: {
  operation: GovernanceOperationView;
  release: ReturnType<typeof useRelease>["release"];
  locale: string;
}) {
  const t = useTranslations();
  const line = describeGovernanceCall(
    operation.call,
    {
      pools: release?.pools ?? [],
      assets: release?.assets ?? [],
      gamesMeta: release?.gamesMeta
    },
    locale,
    t
  );
  const value = BigInt(operation.value);
  return (
    <li className="break-words">
      {line.critical ? (
        <>
          <b className="font-semibold">{t("governance.queue.critical")}</b>{" "}
        </>
      ) : null}
      {line.text}
      {value > 0n ? (
        <> {t("governance.queue.sendsValue", { amount: formatUnits(value, 18) })}</>
      ) : null}
    </li>
  );
}
