"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { HEADING, SECTION_GRID } from "../../../../components/page-styles";
import { ClaimSlip } from "../../../../features/portfolio/claim-slip";
import { PortfolioHead } from "../../../../features/portfolio/portfolio-head";
import { useClaims } from "../../../../features/portfolio/useClaims";
import { useRelease } from "../../../../ssot/release/ReleaseProvider";

const KINDS = ["payable", "rewards", "fee", "vesting", "locked"] as const;

/** What is the wallet's and not in it yet: the claim slip, then what each line means. */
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
    <div className="bg-paper font-text text-body text-carbon">
      <PortfolioHead
        title={t("title")}
        lede={t("lede")}
        connect={t("connect")}
        paper={claims.account ? <ClaimSlip claims={claims} /> : undefined}
      />
      <section aria-labelledby="claims-kinds-title" className="bg-paper py-section text-carbon">
        <div className={SECTION_GRID}>
          <h2 id="claims-kinds-title" className={`mb-head lg:col-span-8 ${HEADING}`}>
            {t("kinds.title")}
          </h2>
          <dl className="border-b border-thermal lg:col-span-12">
            {KINDS.map((kind) => (
              <div
                key={kind}
                className="grid grid-cols-1 gap-x-columns gap-y-1 border-t border-thermal py-5 lg:grid-cols-12"
              >
                <dt className="font-semibold lg:col-span-4">{t(`kinds.${kind}.title`)}</dt>
                <dd className="max-w-[46em] text-faded lg:col-span-8">
                  {t(`kinds.${kind}.detail`)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
