import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { FOCUS_ON_CARBON, LINK } from "../casino/table-room/styles";
import { GovernanceQueue } from "../governance/governance-queue";
import { HEADING, SECTION_GRID } from "../../components/page-styles";

/** What a deposit accepts (`liquidity.rules.items` in every locale); the disclaimer has the full text. */
export const POOL_RULES = ["sharing", "pause", "stuck", "changes", "guardian", "windDown"] as const;

export function RulesSection() {
  const t = useTranslations("liquidity.rules");
  return (
    <section aria-labelledby="liquidity-rules-title" className="bg-carbon py-section text-paper">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-8">
          <h2 id="liquidity-rules-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-lede text-on-carbon-muted">{t("lede")}</p>
        </div>
        <dl className="border-b border-rule-carbon lg:col-span-12">
          {POOL_RULES.map((key) => (
            <div
              key={key}
              className="grid grid-cols-1 gap-x-columns gap-y-2 border-t border-rule-carbon py-6 lg:grid-cols-12"
            >
              <dt className="text-lede font-semibold lg:col-span-4">{t(`items.${key}.title`)}</dt>
              <dd className="max-w-[46em] text-on-carbon-muted lg:col-span-8">
                {t(`items.${key}.detail`)}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          href="/legal/disclaimer"
          className={`mt-6 justify-self-start lg:col-span-12 ${LINK} ${FOCUS_ON_CARBON}`}
        >
          {t("more")}
        </Link>
        <div className="mt-section lg:col-span-12">
          <GovernanceQueue />
        </div>
      </div>
    </section>
  );
}
