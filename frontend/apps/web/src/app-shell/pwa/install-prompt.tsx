"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { useWalletEntry } from "../wallet-entry-context";
import { useCompliance } from "../../features/compliance";
import { BottomStrip } from "../../components/overlay";
import { OUTLINE_ON_CARBON, PAPER_BUTTON } from "../../components/styles";

const DISMISS_KEY = "arbigamefi.pwaInstall.dismissedV1";

/**
 * Lightweight PWA install nudge. Captures the browser's deferred
 * `beforeinstallprompt` event (Chromium) and surfaces a single, dismissable
 * strip. We never auto-prompt — the user taps "Install" to trigger the native
 * dialog. iOS Safari doesn't fire the event, so the strip simply never shows
 * there (no broken UI).
 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallPrompt() {
  const t = useTranslations("app.install");
  const walletEntry = useWalletEntry();
  const { hydrated, entryCleared, cookieConsent } = useCompliance();
  const [deferred, setDeferred] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    // Already installed (standalone display mode) → never show.
    if (window.matchMedia?.("(display-mode: standalone)").matches) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const dismiss = () => {
    if (typeof window !== "undefined") window.sessionStorage.setItem(DISMISS_KEY, "1");
    setVisible(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    try {
      await deferred.userChoice;
    } finally {
      dismiss();
      setDeferred(null);
    }
  };

  // One nag at a time: hold the install strip until the entry gate has cleared
  // and the cookie choice is resolved, so it never stacks on the cookie banner.
  if (!hydrated || !entryCleared || cookieConsent === null) return null;
  if (!visible || !deferred || walletEntry?.eligible) return null;

  return (
    <BottomStrip
      label={t("title")}
      actions={
        <>
          <button type="button" onClick={dismiss} className={OUTLINE_ON_CARBON}>
            {t("dismiss")}
          </button>
          <button type="button" onClick={install} className={PAPER_BUTTON}>
            {t("action")}
          </button>
        </>
      }
    >
      <b className="font-semibold text-paper">{t("title")}</b> {t("description")}
    </BottomStrip>
  );
}
