import * as React from "react";

import { cn } from "../lib/utils";

export type AppShellProps = {
  children: React.ReactNode;
  footer?: React.ReactNode;
  header?: React.ReactNode;
  readOnlyBanner?: React.ReactNode;
  /** A page rebuilt in Carbon copy: it runs edge to edge on carbon and paper. */
  fullBleed?: boolean;
  skipLinkLabel?: string;
};

export function AppShell({
  children,
  footer,
  header,
  readOnlyBanner,
  fullBleed = false,
  skipLinkLabel = "Skip to content"
}: AppShellProps) {
  return (
    <div
      className={cn(
        "min-h-screen",
        fullBleed
          ? "bg-carbon text-paper"
          : "bg-surface-0 text-fg theme-dark selection:bg-brand/20"
      )}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-print focus:bg-paper focus:px-5 focus:py-3 focus:font-semibold focus:text-ink focus:outline-2 focus:outline-offset-2 focus:outline-ink"
      >
        {skipLinkLabel}
      </a>
      {header}
      {readOnlyBanner}

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          "relative z-10 mx-auto w-full focus:outline-none",
          fullBleed ? "max-w-none" : "max-w-[1440px] px-4 pt-10 pb-16 sm:px-6"
        )}
      >
        {children}
      </main>

      {footer}
    </div>
  );
}
