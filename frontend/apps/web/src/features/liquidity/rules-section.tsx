import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Fold, Folds } from "../../components/fold";
import { FOCUS_ON_CARBON, HEADING, LINK, SECTION_GRID } from "../../components/styles";
import { GovernanceQueue } from "../governance/governance-queue";

/** What a deposit accepts (`liquidity.rules.items` in every locale); the disclaimer has the full text. */
export const POOL_RULES = ["sharing", "pause", "stuck", "changes", "guardian", "windDown"] as const;

export function RulesSection() {
  const t = useTranslations("liquidity.rules");
  return (
    <section aria-labelledby="liquidity-rules-title" className="bg-carbon py-section text-paper">
      <div className={SECTION_GRID}>
        <div className="mb-head lg:col-span-5">
          <h2 id="liquidity-rules-title" className={HEADING}>
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[34em] text-on-carbon-muted">{t("lede")}</p>
          <Link href="/legal/disclaimer" className={`mt-6 inline-block ${LINK} ${FOCUS_ON_CARBON}`}>
            {t("more")}
          </Link>
        </div>
        <Folds on="carbon" className="lg:col-span-7">
          {POOL_RULES.map((key) => (
            <Fold key={key} on="carbon" title={t(`items.${key}.title`)}>
              <p>{t(`items.${key}.detail`)}</p>
            </Fold>
          ))}
        </Folds>
        <div className="mt-section lg:col-span-12">
          <GovernanceQueue />
        </div>
      </div>
    </section>
  );
}
