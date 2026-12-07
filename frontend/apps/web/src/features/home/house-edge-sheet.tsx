"use client";

import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { LeaderLine } from "../../components/leader-line";
import { DIVIDER } from "../../components/styles";
import { splitHouseEdge } from "../rewards/house-edge";
import { useRewardPool, useRewardTerms } from "../rewards/use-rewards";
import { exactAmount } from "../../lib/amount";
import { useRelease } from "../../ssot/release/release-provider";

/** The example's stake, in whole tokens. */
const EXAMPLE_STAKE = 100n;

/** What becomes of one bet's house edge, at the rates the contracts give. */
export function HouseEdgeSheet({ closed }: { closed: boolean }) {
  const t = useTranslations("home.ways.sheet");
  const locale = useLocale();
  const { release } = useRelease();
  const pool = useRewardPool();
  const { data: rates } = useRewardTerms(closed ? undefined : pool?.poolId);
  const edgeBps = release?.defaultHouseEdgeBps;
  if (!pool || edgeBps == null) return null;

  const stake = EXAMPLE_STAKE * 10n ** BigInt(pool.decimals);
  const split = splitHouseEdge(
    stake,
    edgeBps,
    closed ? { playerBps: 0, referrerBps: 0, secondReferrerBps: 0 } : rates
  );
  const number = (value: bigint | undefined) =>
    value == null ? "—" : exactAmount(value, pool.decimals);
  const money = (value: bigint) => `${number(value)} ${pool.symbol}`;
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2
  }).format(edgeBps / 10_000);
  const parts = closed
    ? (["pool", "operator"] as const)
    : (["player", "referrer", "pool", "operator"] as const);

  return (
    <article
      aria-label={t("label")}
      className="print-sheet rounded-sheet px-4 pt-6 pb-6 md:px-6 md:pt-7"
    >
      <header className="flex items-baseline justify-between gap-3 text-note text-faded">
        <b className="font-semibold text-ink">ArbiGameFi</b>
        <span>{t("label")}</span>
      </header>
      <dl className="mt-4">
        <LeaderLine label={t("bet")} value={money(stake)} />
        <LeaderLine label={t("edge", { percent })} value={money(split.edge)} />
      </dl>
      <hr className={DIVIDER} />
      <p className="font-semibold">{t("goes", { amount: money(split.edge) })}</p>
      <dl className="mt-2">
        {parts.map((part) => (
          <LeaderLine key={part} label={t(`parts.${part}`)} value={number(split[part])} />
        ))}
      </dl>
      <p className="mt-4 text-note text-faded">{t(closed ? "noteClosed" : "note")}</p>
    </article>
  );
}
