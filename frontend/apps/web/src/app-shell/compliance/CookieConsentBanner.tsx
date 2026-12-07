"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { BottomStrip } from "../../components/overlay";
import { OUTLINE_ON_CARBON } from "../../components/page-styles";
import { FOCUS_ON_CARBON, LINK } from "../../features/casino/table-room/styles";
import { useCompliance } from "./ComplianceProvider";

/**
 * GDPR / CCPA cookie consent. Shown only after the age/terms gate clears, and only until the visitor
 * makes a choice; both answers weigh the same. Analytics stays dark until consent is "accepted"
 * (wired in AnalyticsPageViews via useCompliance). The privacy policy changes the answer later.
 */
export function CookieConsentBanner() {
  const t = useTranslations("compliance.cookies");
  const { hydrated, entryCleared, cookieConsent, setCookieConsent } = useCompliance();

  if (!hydrated || !entryCleared || cookieConsent !== null) return null;

  return (
    <BottomStrip
      label={t("title")}
      actions={
        <>
          <button
            type="button"
            onClick={() => setCookieConsent("rejected")}
            className={OUTLINE_ON_CARBON}
          >
            {t("reject")}
          </button>
          <button
            type="button"
            onClick={() => setCookieConsent("accepted")}
            className={OUTLINE_ON_CARBON}
          >
            {t("accept")}
          </button>
        </>
      }
    >
      {t("description")}{" "}
      <Link href="/legal/privacy" className={`text-paper ${LINK} ${FOCUS_ON_CARBON}`}>
        {t("learnMore")}
      </Link>
    </BottomStrip>
  );
}
