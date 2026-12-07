"use client";

import * as React from "react";
import { ReadOnlyBanner } from "@ssot/ui";
import { AppShell as AppShellFrame } from "@ssot/ui/patterns";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { useRelease } from "../ssot/release/ReleaseProvider";
import { DISABLE_AGE_GATE_IN_DEV } from "../config/dev-flags";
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

/** Every page runs edge to edge in Carbon copy but Operations, the last on the old tokens. */
export function isCarbonCopyPage(pathname: string) {
  return pathname !== "/ops";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations();
  const { readOnly, selectedChainName, chainId, walletChainMismatch } = useRelease();

  return (
    <MobileWalletEntryProvider>
      <AppShellFrame
        skipLinkLabel={t("app.skipToContent")}
        fullBleed={isCarbonCopyPage(pathname)}
        footer={<SiteFooter />}
        header={<SiteHeader />}
        readOnlyBanner={
          readOnly ? (
            walletChainMismatch ? (
              <ReadOnlyBanner
                title={t("app.walletMenu.mismatch.title")}
                reason={t("app.walletMenu.mismatch.description", {
                  target: selectedChainName ?? String(chainId)
                })}
              />
            ) : (
              <ReadOnlyBanner title={t("app.readOnlyTitle")} reason={t("app.writesDisabled")} />
            )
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
