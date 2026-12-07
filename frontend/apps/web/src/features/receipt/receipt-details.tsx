"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { Fold, Folds } from "../../components/fold";
import { HEADING, SECTION_GRID } from "../../components/styles";
import { getExplorerAddressUrl } from "../../config/chain-registry";
import { shortId } from "../../lib/format";
import { RECEIPT_LINK } from "./printed-receipt";
import type { ReceiptPageView } from "./receipt-page-model";

/** The technical details, folded: where the receipt's facts come from, and the turnover allocation. */
export function ReceiptDetails({ view }: { view: Extract<ReceiptPageView, { kind: "printed" }> }) {
  const t = useTranslations("receipt.page.details");
  const locale = useLocale();
  const { bet, allocation } = view;
  const address = (value?: string) =>
    value ? { value: shortId(value), href: getExplorerAddressUrl(bet.chainId, value) } : null;
  const indexed = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC"
  }).format(new Date(view.indexedAt));
  const rows = [
    { key: "player", label: t("player"), ...address(view.player) },
    { key: "referrerL1", label: t("referrerL1"), ...address(view.referrerL1) },
    { key: "referrerL2", label: t("referrerL2"), ...address(view.referrerL2) },
    {
      key: "asset",
      label: t("asset", { symbol: bet.symbol }),
      ...address(view.asset)
    },
    { key: "gameHub", label: t("gameHub"), ...address(bet.gameHub) },
    {
      key: "block",
      label: t("block"),
      value: view.placedBlock == null ? "—" : view.placedBlock.toLocaleString("en-US")
    },
    { key: "event", label: t("event"), value: view.lastEventName },
    {
      key: "indexed",
      label: t("indexed"),
      value: t(`source.${view.source}`, { time: indexed })
    }
  ];
  const percent = allocation
    ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
        allocation.rateBps / 10_000
      )
    : "";

  const shares = allocation
    ? [
        {
          key: "edge",
          label: t("allocation.edge", { rate: percent, turnover: allocation.turnover }),
          value: allocation.edge
        },
        ...(["liquidity", "rakeback", "referrers", "protocol"] as const).map((key) => ({
          key,
          label: t(`allocation.${key}`),
          value: allocation[key]
        }))
      ].filter((share) => share.value)
    : [];

  return (
    <section aria-labelledby="receipt-details-title" className="bg-paper py-section text-carbon">
      <div className={SECTION_GRID}>
        <h2 id="receipt-details-title" className={`mb-head lg:col-span-4 ${HEADING}`}>
          {t("title")}
        </h2>
        <Folds on="paper" className="lg:col-span-8">
          <Fold on="paper" title={t("facts")}>
            <p>{t("lede")}</p>
            <Rows
              rows={rows.map((row) => ({
                key: row.key,
                label: row.label,
                value:
                  "href" in row && row.href ? (
                    <a
                      href={row.href}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={RECEIPT_LINK}
                    >
                      {row.value}
                    </a>
                  ) : (
                    (row.value ?? "—")
                  )
              }))}
            />
          </Fold>
          {allocation ? (
            <Fold on="paper" title={t("allocation.title")}>
              <p>{t("allocation.lede")}</p>
              <Rows rows={shares.map((row) => ({ ...row, value: `${row.value} ${bet.symbol}` }))} />
            </Fold>
          ) : null}
        </Folds>
      </div>
    </section>
  );
}

function Rows({
  rows
}: {
  rows: ReadonlyArray<{ key: string; label: string; value: React.ReactNode }>;
}) {
  return (
    <dl className="mt-5">
      {rows.map((row) => (
        <div
          key={row.key}
          className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
        >
          <dt>{row.label}</dt>
          <dd className="font-semibold text-carbon tabular-nums [overflow-wrap:anywhere]">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
