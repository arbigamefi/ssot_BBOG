"use client";

import * as React from "react";
import { ReadOnlyBanner } from "@ssot/ui";
import { AppShell as AppShellFrame } from "@ssot/ui/patterns";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { useRelease } from "../ssot/release/ReleaseProvider";
import { DISABLE_AGE_GATE_IN_DEV } from "../config/dev-flags";
import { isCasinoModuleSlug } from "../features/casino/modules";
import {
  AgeTermsGate,
  CookieConsentBanner,
  RealityCheckTimer,
  ResponsibleGamblingDialog,
  SelfExclusionGate
} from "./compliance";
import { MobileWalletEntryProvider } from "./MobileWalletEntryProvider";
import { InstallPrompt } from "./pwa/InstallPrompt";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

function isCasinoGameRoom(pathname: string) {
  const match = /^\/casino\/([^/?#]+)$/.exec(pathname);
  return match ? isCasinoModuleSlug(match[1] ?? "") : false;
}

/** Pages rebuilt in Carbon copy run edge to edge and print their own site state (01-brand §11). */
export function isCarbonCopyPage(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/casino" ||
    pathname === "/liquidity" ||
    pathname === "/rewards" ||
    pathname === "/support" ||
    pathname === "/status" ||
    pathname.startsWith("/legal/") ||
    pathname === "/portfolio" ||
    pathname.startsWith("/portfolio/") ||
    pathname.startsWith("/casino/receipt/") ||
    isCasinoGameRoom(pathname)
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations();
  const { readOnly, readOnlyReason, warnings } = useRelease();

  return (
    <MobileWalletEntryProvider>
      <AppShellFrame
        skipLinkLabel={t("app.skipToContent")}
        fullBleed={isCarbonCopyPage(pathname)}
        footer={<SiteFooter />}
        header={<SiteHeader />}
        readOnlyBanner={
          readOnly ? (
            <ReadOnlyBanner
              title={t("app.readOnlyTitle")}
              reason={readOnlyReason ?? t("app.writesDisabled")}
              details={warnings}
            />
          ) : undefined
        }
      >
        <SelfExclusionGate>{children}</SelfExclusionGate>
      </AppShellFrame>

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
