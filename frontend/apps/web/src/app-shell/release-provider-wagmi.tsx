"use client";

import * as React from "react";
import { useAccount } from "wagmi";

import { ReleaseProvider } from "../ssot/release/release-provider";
import { useActiveChain } from "./active-chain-provider";

export function ReleaseProviderWagmi({ children }: { children: React.ReactNode }) {
  const { selectedChainId, selectedChain } = useActiveChain();
  const { isConnected, chainId: walletChainId } = useAccount();
  return (
    <ReleaseProvider
      chainId={selectedChainId}
      selectedChainName={selectedChain?.name}
      walletChainId={isConnected ? walletChainId : undefined}
    >
      {children}
    </ReleaseProvider>
  );
}
