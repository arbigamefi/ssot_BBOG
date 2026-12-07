"use client";

import Link from "next/link";
import * as React from "react";
import { useTranslations } from "next-intl";

import { SECTION_GRID } from "../../components/page-styles";
import { FOCUS_ON_CARBON } from "../casino/table-room/styles";
import { LEGAL_LAYOUT, LEGAL_NAV, type LegalSlug } from "./content";

function indices(count: number) {
  return Array.from({ length: count }, (_, index) => index);
}

/** A legal document in Carbon copy: its key points on carbon beside the title, its text on paper. */
export function LegalPage({ slug }: { slug: LegalSlug }) {
  const t = useTranslations("legal");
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
            <p className="max-w-[42em] lg:col-span-8">
              {t(`pages.${slug}.sections.${index}.body`)}
            </p>
          </section>
        ))}
      </article>
    </div>
  );
}
