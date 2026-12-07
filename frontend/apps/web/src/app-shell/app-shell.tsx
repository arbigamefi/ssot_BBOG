"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { useRelease } from "../ssot/release/release-provider";
import { DISABLE_AGE_GATE_IN_DEV } from "../config/dev-flags";
import {
  AgeTermsGate,
  CookieConsentBanner,
  RealityCheckTimer,
  ResponsibleGamblingDialog,
  SelfExclusionGate
} from "../features/compliance";
import { MobileWalletEntryProvider } from "./mobile-wallet-entry-provider";
import { InstallPrompt } from "./pwa/install-prompt";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("app");
  const { readOnly, selectedChainName, chainId, walletChainMismatch } = useRelease();

  return (
    <MobileWalletEntryProvider>
      <div className="min-h-screen bg-carbon text-paper">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-print focus:bg-paper focus:px-5 focus:py-3 focus:font-semibold focus:text-ink focus:outline-2 focus:outline-offset-2 focus:outline-ink"
        >
          {t("skipToContent")}
        </a>
        <SiteHeader />
        {!readOnly ? null : walletChainMismatch ? (
          <ReadOnlyBanner
            title={t("walletMenu.mismatch.title")}
            reason={t("walletMenu.mismatch.description", {
              target: selectedChainName ?? String(chainId)
            })}
          />
        ) : (
          <ReadOnlyBanner title={t("readOnlyTitle")} reason={t("writesDisabled")} />
        )}
        {/* Pages run edge to edge; each section keeps its own page width. */}
        <main id="main-content" tabIndex={-1} className="relative z-10 w-full focus:outline-none">
          <SelfExclusionGate>{children}</SelfExclusionGate>
        </main>
        <SiteFooter />
      </div>

      {/* Compliance surfaces — render above the shell, ordered by priority:
          age/terms gate blocks everything; cookie banner + RG dialog sit on
          top; the reality-check timer is invisible bookkeeping. */}
      {DISABLE_AGE_GATE_IN_DEV ? null : <AgeTermsGate />}
      <CookieConsentBanner />
      <ResponsibleGamblingDialog />
      <RealityCheckTimer />
      <InstallPrompt />
    </MobileWalletEntryProvider>
  );
}

/** A strip under the site header: the site can be read but takes no bets. */
function ReadOnlyBanner({ title, reason }: { title: string; reason: string }) {
  return (
    <div role="status" className="border-b border-rule-carbon bg-carbon-deep font-text text-note">
      <div className="mx-auto box-content max-w-page px-gutter py-3">
        <p className="font-semibold text-paper">{title}</p>
        <p className="text-on-carbon-muted">{reason}</p>
      </div>
    </div>
  );
}
