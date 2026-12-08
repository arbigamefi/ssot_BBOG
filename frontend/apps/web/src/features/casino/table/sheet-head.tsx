"use client";

import * as React from "react";
import { useTranslations } from "next-intl";

export type SlipSheet = { open: boolean; toggle: () => void };

/**
 * The phone's summary line at the top of the docked sheet. Tapping it opens the whole slip or
 * receipt, under the line's title; it is not drawn above 720px.
 */
export function SheetHead({
  sheet,
  title,
  display,
  action,
  children
}: {
  sheet: SlipSheet;
  /** The summary in words; also the button's name. */
  title: string;
  /** The summary as printed, when it is not just the words: roulette's number balls. */
  display?: React.ReactNode;
  /** A button of its own beside the summary. */
  action?: React.ReactNode;
  /** The figure beside the title, until the open sheet prints it. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("casino.table.sheet");
  return (
    <div className="relative hidden items-center pt-3 before:absolute before:top-[7px] before:left-1/2 before:-ml-5 before:h-1 before:w-10 before:rounded-full before:bg-thermal max-[720px]:flex">
      <button
        type="button"
        aria-expanded={sheet.open}
        aria-label={`${title}. ${sheet.open ? t("close") : t("open")}`}
        onClick={sheet.toggle}
        className="-ml-4 flex min-h-11 min-w-0 flex-auto items-center gap-3 pl-4 text-left text-ink last:-mr-4 last:pr-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      >
        <b className="min-w-0 flex-auto font-semibold">{display ?? title}</b>
        {sheet.open ? null : children}
      </button>
      {action}
    </div>
  );
}
