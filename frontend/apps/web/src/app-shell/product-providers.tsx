"use client";

import * as React from "react";

import { AnalyticsPageViews } from "./analytics-page-views";
import { ActiveChainProvider } from "./active-chain-provider";
import { ComplianceProvider } from "../features/compliance";
import { ReferralAttributionCapture } from "../features/referral/referral-attribution-capture";
import { ReleaseProviderWagmi } from "./release-provider-wagmi";
import { SSOTSDKProvider } from "./ssot-sdk-provider";
import { WalletProviderIsland } from "./wallet-provider-island";

export function ProductProviders({
  children,
  defaultChainId
}: {
  children: React.ReactNode;
  defaultChainId?: string;
}) {
  return (
    // ComplianceProvider sits above analytics so consent can gate tracking.
    <ComplianceProvider>
      <ActiveChainProvider initialChainId={defaultChainId}>
        <WalletProviderIsland>
          <AnalyticsPageViews />
          <ReleaseProviderWagmi>
            <SSOTSDKProvider>
              <ReferralAttributionCapture />
              {children}
            </SSOTSDKProvider>
          </ReleaseProviderWagmi>
        </WalletProviderIsland>
      </ActiveChainProvider>
    </ComplianceProvider>
  );
}
