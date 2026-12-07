import * as React from "react";

import { overlayZ } from "./z";

/** A carbon strip along the bottom of the screen: one sentence and its buttons, nothing blocked. */
export function BottomStrip({
  label,
  children,
  actions
}: {
  label: string;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      className={`fixed inset-x-0 bottom-0 border-t border-rule-carbon bg-carbon-deep pb-[env(safe-area-inset-bottom,0px)] font-text text-note text-paper ${overlayZ.bottomStrip}`}
    >
      <div className="mx-auto box-content flex max-w-page flex-col gap-4 px-gutter py-4 md:flex-row md:items-center md:justify-between md:gap-12">
        <p className="max-w-[60em] text-on-carbon-muted">{children}</p>
        <div className="flex shrink-0 gap-3 max-md:[&>*]:flex-1">{actions}</div>
      </div>
    </div>
  );
}
