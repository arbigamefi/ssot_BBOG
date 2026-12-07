"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { ArrowUpOnSquareIcon } from "@heroicons/react/24/outline";

import { FOCUS_ON_PAPER, LINK } from "../../components/styles";
import { toast } from "../../components/toaster";
import { buildShareUrl } from "./share-link";

/**
 * Shares a receipt's page: the system's share sheet on a touch screen, else the link is copied. A
 * player's own receipt names them as the referrer, and says so; someone else's names nobody.
 */
export function useShareReceipt({
  href,
  player
}: {
  /** The receipt's path. */
  href: string;
  /** The connected wallet, when the bet is its own. */
  player?: string;
}) {
  const t = useTranslations("receipt.share");
  return async () => {
    const url = buildShareUrl({
      href: new URL(href, window.location.origin).toString(),
      referrer: player
    });
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ url });
        if (player) toast.success(t("sharedOwn"), { id: "share" });
      } catch {
        // Closing the sheet without sharing rejects; there is nothing to say.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t(player ? "copiedOwn" : "copied"), { id: "share" });
    } catch {
      toast.error(t("failed"), { id: "share" });
    }
  };
}

/** Shares a receipt from the receipt itself: an underlined label, or its icon alone. */
export function ShareReceipt({
  icon = false,
  className = "",
  ...receipt
}: Parameters<typeof useShareReceipt>[0] & { icon?: boolean; className?: string }) {
  const t = useTranslations("receipt.share");
  const share = useShareReceipt(receipt);
  return (
    <button
      type="button"
      aria-label={icon ? t("label") : undefined}
      onClick={() => void share()}
      className={
        icon
          ? `grid size-11 place-items-center text-ink ${FOCUS_ON_PAPER} ${className}`
          : `inline-flex items-center gap-1.5 text-note text-ink ${LINK} ${FOCUS_ON_PAPER} ${className}`
      }
    >
      {icon ? null : t("label")}
      <ArrowUpOnSquareIcon aria-hidden className={icon ? "size-6" : "size-4 stroke-2"} />
    </button>
  );
}
