"use client";

import * as React from "react";
import { loadEmbeddedRelease, type SSOTRelease } from "@ssot/ssot/release";
import { embeddedChainIds } from "@ssot/ssot/release";

type ReleaseContextValue = {
  chainId: number;
  release?: SSOTRelease;
  readOnly: boolean;
  releaseReadOnly: boolean;
  selectedChainName?: string;
  walletChainId?: number;
  walletChainMismatch: boolean;
};

const ReleaseContext = React.createContext<ReleaseContextValue | null>(null);

export function ReleaseProvider({
  children,
  chainId,
  selectedChainName,
  walletChainId
}: {
  children: React.ReactNode;
  chainId?: number;
  selectedChainName?: string;
  walletChainId?: number;
}) {
  const resolvedChainId = chainId ?? embeddedChainIds[0] ?? 84532;
  const value = React.useMemo<ReleaseContextValue>(() => {
    const walletChainMismatch = Boolean(walletChainId && walletChainId !== resolvedChainId);
    const r = loadEmbeddedRelease(resolvedChainId);
    if (!r.ok) {
      return {
        chainId: resolvedChainId,
        readOnly: true,
        releaseReadOnly: true,
        selectedChainName,
        walletChainId,
        walletChainMismatch
      };
    }
    const releaseReadOnly = r.warnings.length > 0;

    return {
      chainId: resolvedChainId,
      release: r.release,
      readOnly: releaseReadOnly || walletChainMismatch,
      releaseReadOnly,
      selectedChainName,
      walletChainId,
      walletChainMismatch
    };
  }, [resolvedChainId, selectedChainName, walletChainId]);

  return <ReleaseContext.Provider value={value}>{children}</ReleaseContext.Provider>;
}

export function useRelease() {
  const ctx = React.useContext(ReleaseContext);
  if (!ctx) throw new Error("useRelease must be used within ReleaseProvider");
  return ctx;
}
