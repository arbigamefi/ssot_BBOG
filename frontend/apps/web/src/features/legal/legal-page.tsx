"use client";

import Link from "next/link";
import * as React from "react";
import { useLocale, useTranslations } from "next-intl";

import { useCompliance } from "../../app-shell/compliance";
import { SECTION_GRID } from "../../components/page-styles";
import { TERMS_VERSION } from "../../config/legal";
import { SUPPORT_EMAIL } from "../../config/site";
import { FOCUS_ON_CARBON, FOCUS_ON_PAPER, LINK } from "../casino/table-room/styles";
import { ANALYTICS_SECTION, LEGAL_LAYOUT, LEGAL_NAV, type LegalSlug } from "./content";

function indices(count: number) {
  return Array.from({ length: count }, (_, index) => index);
}

function SupportEmail() {
  return (
    <a href={`mailto:${SUPPORT_EMAIL}`} className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}>
      {SUPPORT_EMAIL}
    </a>
  );
}

/** A legal document in Carbon copy: its key points on carbon beside the title, its text on paper. */
export function LegalPage({ slug }: { slug: LegalSlug }) {
  const t = useTranslations("legal");
  const locale = useLocale();
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(TERMS_VERSION)
  );
  const layout = LEGAL_LAYOUT[slug];

  return (
    <div className="bg-paper font-text text-body text-carbon">
      <header className="bg-carbon text-paper">
        <div className={`${SECTION_GRID} gap-y-10 pt-4 pb-section`}>
          <nav aria-label={t("navAria")} className="lg:col-span-12">
            <ul className="flex flex-wrap gap-x-6">
              {LEGAL_NAV.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={item.href}
                    aria-current={item.slug === slug ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center text-on-carbon-muted decoration-1 underline-offset-8 hover:text-paper aria-[current]:font-semibold aria-[current]:text-paper aria-[current]:underline ${FOCUS_ON_CARBON}`}
                  >
                    {t(`nav.${item.slug}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="lg:col-span-6">
            <h1 className="text-display font-extrabold text-balance break-keep">
              {t(`pages.${slug}.title`)}
            </h1>
            <p className="mt-6 max-w-[34em] text-lede text-on-carbon-muted">
              {t(`pages.${slug}.description`)}
            </p>
            <p className="mt-4 text-note text-on-carbon-muted">{t("updated", { date: updated })}</p>
          </div>
          <section
            aria-labelledby="legal-key-points"
            className="lg:col-span-5 lg:col-start-8 lg:mt-3"
          >
            <h2 id="legal-key-points" className="text-lede font-semibold">
              {t("keyPoints")}
            </h2>
            <ul className="mt-4 border-b border-rule-carbon">
              {indices(layout.highlights).map((index) => (
                <li key={index} className="border-t border-rule-carbon py-3 text-on-carbon-muted">
                  {t(`pages.${slug}.highlights.${index}`)}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </header>

      <article className={`${SECTION_GRID} py-section`}>
        {indices(layout.sections).map((index) => (
          <section
            key={index}
            id={`section-${index + 1}`}
            className="grid scroll-mt-6 grid-cols-1 gap-x-columns gap-y-3 border-t border-thermal py-8 last:border-b lg:col-span-12 lg:grid-cols-12"
          >
            <h2 className="text-lede font-semibold text-balance lg:col-span-4">
              {t(`pages.${slug}.sections.${index}.title`)}
            </h2>
            <div className="max-w-[42em] lg:col-span-8">
              <p>
                {t.rich(`pages.${slug}.sections.${index}.body`, { email: () => <SupportEmail /> })}
              </p>
              {slug === "privacy" && index === ANALYTICS_SECTION ? <AnalyticsChoice /> : null}
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}

/** Once a visitor has answered the cookie banner, the privacy policy is where they change it. */
function AnalyticsChoice() {
  const t = useTranslations("legal.analyticsChoice");
  const { cookieConsent, setCookieConsent } = useCompliance();
  if (cookieConsent === null) return null;
  const accepted = cookieConsent === "accepted";
  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
      <span role="status">{t(cookieConsent)}</span>
      <button
        type="button"
        onClick={() => setCookieConsent(accepted ? "rejected" : "accepted")}
        className={`text-ink ${LINK} ${FOCUS_ON_PAPER}`}
      >
        {t(accepted ? "reject" : "accept")}
      </button>
    </p>
  );
}
