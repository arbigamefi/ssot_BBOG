"use client";

import * as React from "react";
import type { SSOTDb } from "@ssot/ssot/indexer";
import type { JournalSink } from "@ssot/ssot/sdk";

/** The browser's own database of the active release, and the journal of what the wallet sent. */
export type SSOTRuntimeContextValue = { db?: SSOTDb; journal?: JournalSink };

export const SSOTRuntimeContext = React.createContext<SSOTRuntimeContextValue | null>(null);

export function useSSOTRuntime(): SSOTRuntimeContextValue {
  const ctx = React.useContext(SSOTRuntimeContext);
  if (!ctx) throw new Error("useSSOTRuntime must be used within SSOTRuntimeProvider");
  return ctx;
}
