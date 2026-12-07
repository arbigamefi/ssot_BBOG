"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { OUTLINE_ON_CARBON, PAPER_BUTTON } from "../../components/page-styles";
import { StatePage } from "../../components/state-page";
import { useCompliance } from "./ComplianceProvider";
import { formatUntil } from "./format-until";
import { isWagerRoute } from "./wager-routes";

/**
 * Hard route-level block for self-excluded players. Rather than threading a
 * guard through every bet entry point, we intercept the wager-bearing routes
 * (shared `isWagerRoute` definition) and replace their content with a block
 * screen until the exclusion window elapses. Browsing marketing / legal /
 * portfolio stays allowed so the player can still review history and find help.
 */
export function SelfExclusionGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("compliance.selfExcludedGate");
  const { hydrated, isSelfExcluded, selfExcludedUntil } = useCompliance();

  if (!hydrated || !isSelfExcluded || !selfExcludedUntil || !isWagerRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <StatePage
      title={t("title")}
      lede={t("description", { until: formatUntil(selfExcludedUntil, locale) })}
      actions={
        <>
          <Link href="/support#control" className={PAPER_BUTTON}>
            {t("getHelp")}
          </Link>
          <Link href="/portfolio/activity" className={OUTLINE_ON_CARBON}>
            {t("viewHistory")}
          </Link>
        </>
      }
    />
  );
}
