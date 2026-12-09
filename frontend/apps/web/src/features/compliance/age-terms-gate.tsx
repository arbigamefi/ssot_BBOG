"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { SlipDialog } from "../../components/overlay";
import { FOCUS_ON_PAPER, LINK, MAIN_BUTTON } from "../../components/styles";
import { useCompliance } from "./compliance-provider";
import { isLiquidityRoute, isWagerRoute } from "./wager-routes";

/**
 * Entry gate for the games and the liquidity page: a slip nobody can dismiss until the visitor
 * confirms age and local law and accepts the current Terms. Taking money out never depends on it: on
 * the liquidity page it lets a provider through to withdraw only. Marketing, legal, support and
 * status pages are not gated, so:
 *   1. visitors can read the Terms/Privacy they must accept (no catch-22), and
 *   2. the public landing pages stay open for SEO and conversion.
 *
 * Acceptance is a browser-wide flag: the gate returns only when the Terms change.
 */
export function AgeTermsGate() {
  const pathname = usePathname();
  const { hydrated, entryCleared, withdrawOnly } = useCompliance();
  const liquidity = isLiquidityRoute(pathname);

  // Avoid SSR/client flash — only decide after hydration reads storage, and
  // only on the routes that actually require clearance.
  if (!hydrated || entryCleared) return null;
  if (!isWagerRoute(pathname) && !(liquidity && !withdrawOnly)) return null;
  return <EntrySlip liquidity={liquidity} />;
}

function EntrySlip({ liquidity }: { liquidity: boolean }) {
  const t = useTranslations("compliance.gate");
  const { terms, confirmAgeAndTerms, setWithdrawOnly } = useCompliance();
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
      <p className="mt-2 flex flex-wrap justify-center gap-x-6">
        {liquidity ? (
          <button
            type="button"
            onClick={() => setWithdrawOnly(true)}
            className={`min-h-11 ${LINK} ${FOCUS_ON_PAPER}`}
          >
            {t("withdrawOnly")}
          </button>
        ) : null}
        <Link href="/" className={`inline-flex min-h-11 items-center ${LINK} ${FOCUS_ON_PAPER}`}>
          {t("leave")}
        </Link>
      </p>
    </SlipDialog>
  );
}
