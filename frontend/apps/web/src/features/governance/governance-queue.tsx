"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { HEADING } from "../../components/page-styles";
import { ChangeList } from "./change-list";
import { groupOperations, useGovernanceQueue } from "./useGovernance";

/**
 * For liquidity providers: every change waiting in the 72-hour timelock or ready to execute, so one
 * who disagrees can withdraw an unlocked deposit first (ADR-0037 §2, §3). It sits on carbon, under
 * a section's heading or, with `heading="h2"`, as a section of its own.
 */
export function GovernanceQueue({ heading: Heading = "h3" }: { heading?: "h2" | "h3" }) {
  const t = useTranslations("governance.queue");
  const queue = useGovernanceQueue();

  return (
    <section aria-labelledby="governance-queue-title" data-testid="governance-queue">
      <Heading
        id="governance-queue-title"
        className={Heading === "h2" ? HEADING : "text-lede font-semibold"}
      >
        {t("title")}
      </Heading>
      <p className={`max-w-[46em] text-on-carbon-muted ${Heading === "h2" ? "mt-4" : "mt-2"}`}>
        {t("explainer")}
      </p>
      <div className="mt-6">
        <ChangeList
          read={queue}
          groups={groupOperations(queue.data?.operations ?? [])}
          empty={t("empty")}
        />
      </div>
    </section>
  );
}
