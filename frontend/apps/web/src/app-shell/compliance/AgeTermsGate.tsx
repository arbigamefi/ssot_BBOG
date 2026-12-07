"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { SlipDialog } from "../../components/overlay";
import { FOCUS_ON_PAPER, LINK, MAIN_BUTTON } from "../../features/casino/table-room/styles";
import { useCompliance } from "./ComplianceProvider";
import { isWagerRoute } from "./wager-routes";

/**
 * Entry gate for wager routes: a slip nobody can dismiss until the visitor confirms age and local
 * law and accepts the current Terms. Only wager-bearing routes (casino) are gated. Marketing, legal,
 * support and status pages never are, so:
 *   1. visitors can read the Terms/Privacy they must accept (no catch-22), and
 *   2. the public landing pages stay open for SEO and conversion.
 *
 * Acceptance is a browser-wide flag: the gate returns only when the Terms change.
 */
export function AgeTermsGate() {
  const pathname = usePathname();
  const { hydrated, entryCleared } = useCompliance();

  // Avoid SSR/client flash — only decide after hydration reads storage, and
  // only on the routes that actually require clearance.
  if (!hydrated || entryCleared || !isWagerRoute(pathname)) return null;
  return <EntrySlip />;
}

function EntrySlip() {
  const t = useTranslations("compliance.gate");
  const { terms, confirmAgeAndTerms } = useCompliance();
  const [checked, setChecked] = React.useState({ age: false, jurisdiction: false, terms: false });
  // Someone who accepted an earlier version is told why they are asked again.
  const changed = terms !== null;

  const legalLink = (href: string) =>
    function LegalLink(chunks: React.ReactNode) {
      return (
        <Link href={href} target="_blank" className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
          {chunks}
        </Link>
      );
    };

  const lines = {
    age: t("age"),
    jurisdiction: t("jurisdiction"),
    terms: t.rich("terms", {
      terms: legalLink("/legal/terms"),
      privacy: legalLink("/legal/privacy")
    })
  };

  return (
    <SlipDialog
      title={t(changed ? "changedTitle" : "title")}
      lede={t(changed ? "changedLede" : "lede")}
    >
      <div className="mt-5 border-b border-thermal text-carbon">
        {(Object.keys(lines) as Array<keyof typeof lines>).map((key) => (
          <label
            key={key}
            className="flex cursor-pointer items-start gap-3 border-t border-thermal py-3"
          >
            <input
              type="checkbox"
              checked={checked[key]}
              onChange={(event) => {
                const next = event.currentTarget.checked;
                setChecked((current) => ({ ...current, [key]: next }));
              }}
              className={`mt-0.5 size-5 shrink-0 accent-ink ${FOCUS_ON_PAPER}`}
            />
            <span>{lines[key]}</span>
          </label>
        ))}
      </div>
      <button
        type="button"
        disabled={!Object.values(checked).every(Boolean)}
        onClick={confirmAgeAndTerms}
        className={`mt-6 w-full ${MAIN_BUTTON}`}
      >
        {t("enter")}
      </button>
      <p className="mt-2 text-center">
        <Link href="/" className={`inline-flex min-h-11 items-center ${LINK} ${FOCUS_ON_PAPER}`}>
          {t("leave")}
        </Link>
      </p>
    </SlipDialog>
  );
}
