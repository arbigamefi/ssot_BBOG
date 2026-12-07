import * as React from "react";

import { SECTION_GRID } from "./page-styles";

/**
 * A page that has nothing to show but a message: what happened, and where to go. What it can print
 * (an error's number) hangs from the printer's slot.
 */
export function StatePage({
  title,
  lede,
  actions,
  paper,
  testId
}: {
  title: string;
  lede: string;
  actions: React.ReactNode;
  paper?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className="bg-carbon font-text text-body text-paper" data-testid={testId}>
      <div
        className={`${SECTION_GRID} min-h-[60vh] content-center gap-y-12 pt-12 pb-section md:pt-16`}
      >
        <div className="lg:col-span-7">
          <h1 className="text-display font-extrabold text-balance break-keep">{title}</h1>
          <p className="mt-6 max-w-[34em] text-lede text-on-carbon-muted">{lede}</p>
          <div className="mt-8 flex flex-wrap gap-3">{actions}</div>
        </div>
        {paper ? (
          <div className="w-full max-w-[400px] lg:col-span-4 lg:col-start-9 lg:self-center">
            <div aria-hidden="true" className="print-slot relative z-10 h-4" />
            <div className="mx-4 -mt-2 overflow-hidden">
              <div className="print-sheet print-torn px-5 pt-10 pb-12">{paper}</div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
