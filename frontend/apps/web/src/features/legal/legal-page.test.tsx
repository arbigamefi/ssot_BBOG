import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../i18n/locales/en/common.json";
import ptBR from "../../i18n/locales/pt-BR/common.json";
import ru from "../../i18n/locales/ru/common.json";
import tr from "../../i18n/locales/tr/common.json";
import zhHans from "../../i18n/locales/zh-Hans/common.json";
import { LEGAL_LAYOUT, LEGAL_SLUGS, type LegalSlug } from "./content";
import { LegalPage } from "./legal-page";

type LegalPageCopy = {
  title: string;
  description: string;
  highlights: Record<string, string>;
  sections: Record<string, { title: string; body: string }>;
};

type LocaleName = "en" | "zh-Hans" | "pt-BR" | "ru" | "tr";

const LOCALES = { en, "zh-Hans": zhHans, "pt-BR": ptBR, ru, tr } as unknown as Record<
  LocaleName,
  { legal: { pages: Record<LegalSlug, LegalPageCopy> } }
>;

function keys(count: number) {
  return Array.from({ length: count }, (_, index) => String(index));
}

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

const state = vi.hoisted(() => ({
  cookieConsent: null as "accepted" | "rejected" | null,
  setCookieConsent: vi.fn()
}));
vi.mock("../../app-shell/compliance", () => ({ useCompliance: () => state }));

function renderPage(slug: LegalSlug) {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <LegalPage slug={slug} />
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  state.cookieConsent = null;
  state.setCookieConsent.mockReset();
});

describe("LegalPage", () => {
  it("renders the active legal document and peer navigation", () => {
    renderPage("terms");

    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeDefined();
    expect(screen.getByText("Use of the frontend")).toBeDefined();
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe(
      "/legal/privacy"
    );
    expect(screen.getByRole("link", { name: "Risk disclaimer" }).getAttribute("href")).toBe(
      "/legal/disclaimer"
    );
    expect(screen.getByRole("link", { name: "Terms" }).getAttribute("aria-current")).toBe("page");
  });

  it("keeps risk content in the disclaimer surface", () => {
    renderPage("disclaimer");

    expect(screen.getByRole("heading", { name: "Risk Disclaimer" })).toBeDefined();
    expect(screen.getByText("Protocol risk")).toBeDefined();
    expect(screen.getByText("Outcome and settlement risk")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Exits during an incident" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Asset issuer" })).toBeDefined();
  });

  it("renders every configured section of the terms, from bets and voids to governance", () => {
    renderPage("terms");

    for (const name of [
      "Bets and limits",
      "Results, refunds and voids",
      "Who decides about voids",
      "Pauses and stopped games",
      "Governance and changes",
      "Providing liquidity",
      "No universal availability"
    ]) {
      expect(screen.getByRole("heading", { name })).toBeDefined();
    }
    // One heading per section plus the key points.
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(
      LEGAL_LAYOUT.terms.sections + 1
    );
  });

  it("says who may use the site, how to complain and when the text last changed", () => {
    renderPage("terms");
    for (const name of [
      "Who can use this site",
      "Responsible gambling",
      "No warranty and limits of liability",
      "Complaints and disputes",
      "Changes to these terms"
    ]) {
      expect(screen.getByRole("heading", { name })).toBeDefined();
    }
    expect(screen.getByRole("link", { name: "support@arbigamefi.com" }).getAttribute("href")).toBe(
      "mailto:support@arbigamefi.com"
    );
    expect(screen.getByText("Last updated December 7, 2026")).toBeDefined();
  });

  it("names the services that receive data and lets a visitor change the analytics choice", () => {
    renderPage("privacy");
    expect(screen.getByText(/WalletConnect and, on phones, MetaMask/)).toBeDefined();
    expect(screen.getByText(/Cloudflare counts visits/)).toBeDefined();
    // Nothing to change until the cookie banner has been answered.
    expect(screen.queryByRole("button")).toBeNull();

    cleanup();
    state.cookieConsent = "accepted";
    renderPage("privacy");
    fireEvent.click(screen.getByRole("button", { name: "Reject analytics" }));
    expect(state.setCookieConsent).toHaveBeenCalledWith("rejected");
  });

  it.each(Object.keys(LOCALES) as LocaleName[])(
    "translates every legal page in full in %s",
    (locale) => {
      const pages = LOCALES[locale].legal.pages;
      const english = LOCALES.en.legal.pages;
      for (const slug of LEGAL_SLUGS) {
        const page = pages[slug];
        expect(Object.keys(page.highlights)).toEqual(keys(LEGAL_LAYOUT[slug].highlights));
        expect(Object.keys(page.sections)).toEqual(keys(LEGAL_LAYOUT[slug].sections));
        const texts = [
          page.title,
          page.description,
          ...Object.values(page.highlights),
          ...Object.values(page.sections).flatMap((section) => [section.title, section.body])
        ];
        for (const text of texts) expect(text.trim().length).toBeGreaterThan(0);
        if (locale !== "en") {
          // A copied English body would mean the page silently shows English.
          for (const [index, section] of Object.entries(page.sections)) {
            expect(section.body).not.toBe(english[slug].sections[index]?.body);
          }
        }
      }
    }
  );
});
