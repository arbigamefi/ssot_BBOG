"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { SECTION_GRID } from "../../components/styles";
import { getExplorerAddressUrl } from "../../config/chain-registry";
import { shortId } from "../../lib/format";
import { RECEIPT_LINK } from "./printed-receipt";
import type { ReceiptPageView } from "./receipt-page-model";

/** Where the receipt's facts come from, on paper: addresses, the index, the turnover allocation. */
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
        <div className="mb-head lg:col-span-7">
          <h2
            id="receipt-details-title"
            className="text-heading font-extrabold text-balance break-keep"
          >
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-faded">{t("lede")}</p>
        </div>
        <dl className="lg:col-span-7">
          {rows.map((row) => (
            <div
              key={row.key}
              className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[14em_minmax(0,1fr)]"
            >
              <dt className="text-faded">{row.label}</dt>
              <dd className="font-semibold tabular-nums [overflow-wrap:anywhere]">
                {"href" in row && row.href ? (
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
                )}
              </dd>
            </div>
          ))}
        </dl>
        {allocation ? (
          <div className="mt-section lg:col-span-7">
            <h3 className="text-lede font-extrabold">{t("allocation.title")}</h3>
            <p className="mt-2 max-w-[34em] text-faded">{t("allocation.lede")}</p>
            <dl className="mt-6">
              {shares.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <dt className="text-faded">{row.label}</dt>
                  <dd className="font-semibold tabular-nums sm:text-right">
                    {row.value} {bet.symbol}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}
