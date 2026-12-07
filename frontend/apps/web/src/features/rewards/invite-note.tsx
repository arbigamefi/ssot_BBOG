"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { getCasinoAccess, isBettingClosed } from "../../config/casino-access";
import { FOCUS_ON_CARBON, LINK } from "../../components/styles";
import { shortId } from "../../lib/format";
import { useRelease } from "../../ssot/release/release-provider";
import { useReferrer, useRewardPool, useRewardTerms } from "./use-rewards";

/** Whose link a visitor came through, and what it gives them. */
export function InviteNote() {
  const t = useTranslations("rewards.invite");
  const locale = useLocale();
  const { chainId } = useRelease();
  const { invited } = useReferrer();
  const closed = isBettingClosed(getCasinoAccess(chainId));
  const pool = useRewardPool();
  const { data: rates } = useRewardTerms(invited && !closed ? pool?.poolId : undefined);
  if (!invited || closed || !rates?.playerBps) return null;
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2
  }).format(rates.playerBps / 10_000);
  return (
    <p className="border-b border-rule-carbon bg-carbon-deep py-2 text-note text-on-carbon-muted">
      <span className="mx-auto box-content block max-w-page px-gutter">
        {t("text", { wallet: shortId(invited), percent })}{" "}
        <Link href="/rewards" className={`text-paper ${LINK} ${FOCUS_ON_CARBON}`}>
          {t("more")}
        </Link>
      </span>
    </p>
  );
}
