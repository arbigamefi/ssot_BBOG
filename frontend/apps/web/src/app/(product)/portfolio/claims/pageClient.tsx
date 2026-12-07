"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { ClaimSlip } from "../../../../features/portfolio/claim-slip";
import { PortfolioHead } from "../../../../features/portfolio/portfolio-head";
import { useClaims } from "../../../../features/portfolio/use-claims";
import { useRelease } from "../../../../ssot/release/release-provider";

/** What is the wallet's and not in it yet, on the claim slip. */
export function ClaimsPageClient() {
  const t = useTranslations("portfolio.claims");
  const { release } = useRelease();
  const claims = useClaims();
  if (!release)
    return (
      <div className="bg-carbon font-text text-body text-paper">
        <PortfolioHead title={t("title")} lede={t("noRelease")} />
      </div>
    );
  return (
    <div className="bg-carbon font-text text-body text-paper">
      <PortfolioHead
        title={t("title")}
        lede={t("lede")}
        connect={t("connect")}
        paper={claims.account ? <ClaimSlip claims={claims} /> : undefined}
      />
    </div>
  );
}
