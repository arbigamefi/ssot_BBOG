"use client";

import * as React from "react";

import { AnalyticsPageViews } from "./AnalyticsPageViews";
import { ActiveChainProvider } from "./ActiveChainProvider";
import { ComplianceProvider } from "../features/compliance";
import { ReferralAttributionCapture } from "../features/referral/ReferralAttributionCapture";
import { ReleaseProviderWagmi } from "./ReleaseProviderWagmi";
import { SSOTSDKProvider } from "./SSOTSDKProvider";
import { WalletProviderIsland } from "./WalletProviderIsland";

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
