"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { DIVIDER } from "../../components/styles";
import { shortId } from "../../lib/format";
import type { ReceiptPageView } from "./receipt-page-model";

/** A bet still on its way, or whose amounts are not all indexed: paper still printing, no stamp. */
export function UnprintedReceipt({
  view,
  game,
  chainName
}: {
  view: Extract<ReceiptPageView, { kind: "pending" | "indexing" }>;
  game: string;
  chainName: string;
}) {
  const t = useTranslations("receipt");
  const locale = useLocale();
  const { bet } = view;
  const deadline =
    view.kind === "pending" && view.refundDeadline
      ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
          new Date(view.refundDeadline)
        )
      : undefined;
  return (
    <article
      aria-label={t("label", { id: bet.betId })}
      className="print-sheet relative rounded-b-sheet px-5 pt-6 pb-6 md:px-7 md:pt-8"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("bet", { id: bet.betId })}</span>
      </header>
      <p className="mt-4 text-lede font-semibold">{game}</p>
      <p className="text-note text-faded">
        {view.kind === "pending" && view.placedBlock != null
          ? t("where", { chain: chainName, block: view.placedBlock.toLocaleString("en-US") })
          : chainName}
      </p>
      <hr className={DIVIDER} />
      <p role="status" className="font-semibold">
        {t(`printing.${view.kind === "pending" ? view.state : "indexing"}`)}
      </p>
      <div aria-hidden="true" className="print-feed mt-3 h-3 motion-safe:animate-feed" />
      {view.kind === "pending" && view.stake ? (
        <ul className="mt-4">
          <li className="flex items-baseline gap-2 py-1">
            <span>{t("lines.stake")}</span>
            <span aria-hidden="true" className="print-leader" />
            <span className="font-semibold tabular-nums">
              {view.stake} {bet.symbol}
            </span>
          </li>
        </ul>
      ) : null}
      {deadline ? (
        <p className="mt-2 text-note">{t("printing.refund", { time: deadline })}</p>
      ) : null}
      {view.kind === "pending" && view.requestId ? (
        <>
          <hr className={DIVIDER} />
          <dl className="grid grid-cols-[8em_minmax(0,1fr)] gap-2 text-note">
            <dt className="text-faded">{t("proof.request")}</dt>
            <dd className="font-semibold tabular-nums">{shortId(view.requestId)}</dd>
          </dl>
        </>
      ) : null}
    </article>
  );
}
