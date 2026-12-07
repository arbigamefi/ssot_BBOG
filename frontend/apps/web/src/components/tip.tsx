"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

import { usePopover } from "./overlay";
import { FOCUS_ON_PAPER } from "./styles";

/**
 * What a term on paper means, behind a "?" beside it. The note covers the width of the row below the
 * term, so the row is positioned (`relative`).
 */
export function Tip({ term, children }: { term: string; children: React.ReactNode }) {
  const t = useTranslations("app");
  const { open, rootRef, onBlur, panelId, triggerProps } = usePopover<HTMLSpanElement>();
  return (
    <span ref={rootRef} onBlur={onBlur}>
      <button
        {...triggerProps}
        aria-label={t("tip", { term })}
        className={`relative ml-1.5 inline-grid size-[18px] place-items-center rounded-full border border-faded align-[1px] text-[12px] leading-none font-semibold text-faded before:absolute before:-inset-3 hover:border-ink hover:text-ink aria-expanded:border-ink aria-expanded:bg-ink aria-expanded:text-paper ${FOCUS_ON_PAPER}`}
      >
        ?
      </button>
      <span
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-20 rounded-print bg-carbon px-4 py-3 text-note font-normal text-pretty text-paper"
      >
        {children}
      </span>
    </span>
  );
}
