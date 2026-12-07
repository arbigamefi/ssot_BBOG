"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { getExplorerTxUrl } from "../../app-shell/chain-registry";
import { formatLocalDateTime } from "../../i18n/format";
import { useRelease } from "../../ssot/release/ReleaseProvider";
import { formatUnits } from "../betting/model/units";
import { describeGovernanceCall, shortAddress } from "./describe";
import type { GovernanceOperationView, GovernanceQueueResponse } from "./types";
import type { groupOperations } from "./useGovernance";

/**
 * Timelock changes on carbon, each with its state, its transactions and its calls in words. It says
 * nothing is scheduled only when the index was read and is up to date.
 */
export function ChangeList({
  read,
  groups,
  empty
}: {
  read: { isPending: boolean; isError: boolean; data?: GovernanceQueueResponse };
  groups: ReturnType<typeof groupOperations>;
  empty: string;
}) {
  const t = useTranslations("governance.queue");
  const locale = useLocale();
  const { data } = read;
  if (read.isPending) {
    return (
      <p role="status" className="text-on-carbon-muted">
        {t("loading")}
      </p>
    );
  }
  if (!data || read.isError || data.source === "unavailable") {
    return <p role="alert">{t("unavailable")}</p>;
  }
  return (
    <>
      {data.coverage.stale ? (
        <p role="status">
          {data.coverage.indexedThroughAt
            ? t("stale", {
                time: formatLocalDateTime(data.coverage.indexedThroughAt / 1000, locale)
              })
            : t("staleUnknown")}
        </p>
      ) : null}
      {groups.length === 0 && !data.coverage.stale ? (
        <p className="font-semibold">{empty}</p>
      ) : null}
      {groups.length > 0 ? (
        <ul className="mt-6 border-b border-rule-carbon">
          {groups.map(({ operationId, calls }) => (
            <li
              key={operationId}
              className="grid grid-cols-1 gap-x-columns gap-y-2 border-t border-rule-carbon py-6 lg:grid-cols-12"
            >
              <div className="lg:col-span-4">
                <ChangeState operation={calls[0]!} />
              </div>
              <ul className="grid gap-2 lg:col-span-8">
                {calls.map((operation) => (
                  <CallLine key={operation.index} operation={operation} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** When the change can run, or how it ended, and the transactions that say so. */
function ChangeState({ operation }: { operation: GovernanceOperationView }) {
  const t = useTranslations("governance.queue");
  const locale = useLocale();
  const { state, readyAt } = operation;
  const waiting = state === "waiting" && readyAt * 1000 > Date.now();
  return (
    <>
      <p className="font-semibold">
        {waiting
          ? t("executableFrom", { time: formatLocalDateTime(readyAt, locale) })
          : t(state === "waiting" ? "ready" : state)}
      </p>
      <TxLink hash={operation.scheduledTxHash} text="scheduledTx" />
      <TxLink hash={operation.executedTxHash} text="executedTx" />
      <TxLink hash={operation.cancelledTxHash} text="cancelledTx" />
    </>
  );
}

/** A transaction on carbon, on its own line: "Scheduled in 0x1234…abcd". */
export function TxLink({
  hash,
  text
}: {
  hash?: string;
  text: "scheduledTx" | "executedTx" | "cancelledTx" | "tx";
}) {
  const t = useTranslations("governance.queue");
  const { chainId } = useRelease();
  const href = getExplorerTxUrl(chainId, hash);
  if (!hash || !href) return null;
  return (
    <p>
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="text-note text-on-carbon-muted underline decoration-1 underline-offset-4 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-paper"
      >
        {t(text, { tx: shortAddress(hash) })}
      </a>
    </p>
  );
}

/** One call in words. */
function CallLine({ operation }: { operation: GovernanceOperationView }) {
  const t = useTranslations();
  const locale = useLocale();
  const { release } = useRelease();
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
