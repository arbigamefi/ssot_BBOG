export type LegalSlug = "terms" | "privacy" | "disclaimer";

export const LEGAL_SLUGS: readonly LegalSlug[] = ["terms", "privacy", "disclaimer"];

export const LEGAL_NAV: ReadonlyArray<{ slug: LegalSlug; href: string }> = [
  { slug: "terms", href: "/legal/terms" },
  { slug: "privacy", href: "/legal/privacy" },
  { slug: "disclaimer", href: "/legal/disclaimer" }
];

/** The privacy policy section about analytics, where a visitor can change their choice. */
export const ANALYTICS_SECTION = 3;

/** Number of key points and sections each page renders from `legal.pages.<slug>` in every locale. */
export const LEGAL_LAYOUT: Readonly<Record<LegalSlug, { highlights: number; sections: number }>> = {
  terms: { highlights: 6, sections: 17 },
  privacy: { highlights: 4, sections: 9 },
  disclaimer: { highlights: 4, sections: 10 }
};
