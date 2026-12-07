"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { embeddedChainIds } from "@ssot/ssot/release";
import { WagmiProvider, createConfig, http } from "wagmi";
import { arbitrum, arbitrumSepolia, base, baseSepolia, mainnet } from "wagmi/chains";
import {
  RainbowKitProvider,
  connectorsForWallets,
  lightTheme,
  type Theme
} from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  metaMaskWallet,
  okxWallet,
  rainbowWallet,
  trustWallet,
  walletConnectWallet
} from "@rainbow-me/rainbowkit/wallets";
import { browserWalletWhenAvailable } from "./wallet-connectors";
import { WalletDappHandoff } from "./wallet-dapp-handoff";

import { QueryProvider } from "./query-provider";
import type { AppLocale } from "../i18n/config";
import { resolveMainnetEnsRpcUrl, resolvePublicRpcUrl, withConfiguredRpc } from "../config/rpc";

const CHAIN_BY_ID: Record<number, any> = {
  [arbitrum.id]: arbitrum,
  [arbitrumSepolia.id]: arbitrumSepolia,
  [base.id]: base,
  [baseSepolia.id]: baseSepolia
};

const supportedChainDefs = embeddedChainIds.map((id) => CHAIN_BY_ID[id]).filter(Boolean);

// The generic NEXT_PUBLIC_RPC_URL fallback is only safe for a single-chain
// deployment (one URL ≠ multiple networks). With >1 embedded chain we require
// per-chain URLs or an Alchemy key, both of which are correct per network.
const allowGenericFallback = supportedChainDefs.length <= 1;

const supportedChains = supportedChainDefs.map((chain) =>
  withConfiguredRpc(chain, undefined, { allowGenericFallback })
);

const appChains =
  supportedChains.length > 0
    ? supportedChains
    : [withConfiguredRpc(baseSepolia, undefined, { allowGenericFallback: true })];

const enableEnsLookup = process.env.NEXT_PUBLIC_ENABLE_ENS_LOOKUP === "true";

// Ethereum mainnet is appended purely as an ENS-resolution chain. It never
// appears in the network switcher (that's driven by embeddedChainIds) and is
// never used for transactions — only `useEnsName`/`useEnsAvatar` read it.
const chains = [...appChains, ...(enableEnsLookup ? [mainnet] : [])] as unknown as readonly [
  typeof baseSepolia,
  ...(typeof baseSepolia)[]
];

const transports = Object.fromEntries(
  chains.map((chain: any) => [
    chain.id,
    http(chain.id === mainnet.id ? resolveMainnetEnsRpcUrl() : resolvePublicRpcUrl(chain.id))
  ])
);

/**
 * WalletConnect project ID — required for WalletConnect-backed pairing.
 * Grab a free ID at https://cloud.walletconnect.com and set
 * NEXT_PUBLIC_WC_PROJECT_ID in your .env.local.
 *
 * DApp-browser handoff does not use a pairing relay. WalletConnect still needs
 * a valid project and allowed origin; warn when the project is missing.
 */
const WC_PROJECT_ID =
  process.env.NEXT_PUBLIC_WC_PROJECT_ID && process.env.NEXT_PUBLIC_WC_PROJECT_ID.length > 0
    ? process.env.NEXT_PUBLIC_WC_PROJECT_ID
    : "DEMO_DO_NOT_USE_IN_PRODUCTION";

if (typeof window !== "undefined" && WC_PROJECT_ID === "DEMO_DO_NOT_USE_IN_PRODUCTION") {
  console.warn(
    "[wallet] NEXT_PUBLIC_WC_PROJECT_ID is not set. WalletConnect-backed wallets will fail. " +
      "Get a free project ID at https://cloud.walletconnect.com."
  );
}

/**
 * Explicit, hand-picked connector list. We use RainbowKit's modal UI for the
 * picker, but we own the wallet ordering and stay independent of the
 * `getDefaultConfig` opinions (which keeps changing across RK releases).
 *
 * Order is intentional — most-installed wallets first so the modal lands on
 * a winning option for the median player.
 */
const connectors = connectorsForWallets(
  [
    {
      groupName: "Popular",
      wallets: [metaMaskWallet, coinbaseWallet, walletConnectWallet, trustWallet, rainbowWallet]
    },
    {
      groupName: "Other",
      wallets: [okxWallet, browserWalletWhenAvailable]
    }
  ],
  {
    appName: "ArbiGameFi",
    projectId: WC_PROJECT_ID
  }
);

const wagmiConfig = createConfig({
  chains,
  ssr: true,
  transports,
  connectors,
  // Aggregate concurrent `eth_call` reads through Multicall3 instead of sending
  // one HTTP request per read. The SDK issues reads in batches already — a bank
  // snapshot is four reads, XP buckets four, bet pre-flight solvency four — so
  // without this each of those costs four provider requests instead of one.
  // Every embedded chain has Multicall3 at the canonical address, and viem
  // falls back to individual calls for any chain that does not.
  //
  // Note: viem's `http({ batch: true })` is a different thing (JSON-RPC request
  // coalescing). It saves HTTP round-trips but not provider quota, because
  // providers meter per RPC method call. Multicall aggregation is what actually
  // reduces the billed call count.
  batch: { multicall: true }
});

// The connect dialog is the first thing a new player opens, so it is a slip like the site's own
// dialogs: paper over the darkened page, ink for what can be pressed, the same corners and face.
// RainbowKit drops the slash from theme values, so alpha comes from color-mix.
const token = (name: string, percent = 100) =>
  percent === 100
    ? `hsl(var(--${name}))`
    : `color-mix(in srgb, hsl(var(--${name})) ${percent}%, transparent)`;
const paperTheme = lightTheme({
  accentColor: token("ink"),
  accentColorForeground: token("paper"),
  borderRadius: "small",
  overlayBlur: "none"
});
const walletModalTheme: Theme = {
  ...paperTheme,
  colors: {
    ...paperTheme.colors,
    actionButtonBorder: token("thermal"),
    actionButtonBorderMobile: token("thermal"),
    actionButtonSecondaryBackground: token("thermal", 35),
    closeButton: token("ink"),
    closeButtonBackground: token("thermal", 35),
    downloadBottomCardBackground: token("paper"),
    downloadTopCardBackground: token("paper"),
    error: token("ink"),
    generalBorder: token("thermal"),
    generalBorderDim: token("thermal", 50),
    menuItemBackground: token("thermal", 35),
    modalBackdrop: token("carbon-deep", 95),
    modalBackground: token("paper"),
    modalBorder: "transparent",
    modalText: token("carbon"),
    modalTextDim: token("faded"),
    modalTextSecondary: token("faded"),
    selectedOptionBorder: token("ink"),
    standby: token("ink")
  },
  fonts: {
    body: 'var(--font-schibsted, "Schibsted Grotesk"), "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", var(--font-inter, "Inter"), system-ui, sans-serif'
  },
  radii: {
    actionButton: "var(--corner-print)",
    connectButton: "var(--corner-print)",
    menuButton: "var(--corner-print)",
    modal: "var(--corner-sheet)",
    modalMobile: "var(--corner-sheet)"
  },
  shadows: {
    ...paperTheme.shadows,
    dialog: "none",
    selectedOption: "none",
    selectedWallet: "none",
    walletLogo: "none"
  }
};

export function WalletProviderIsland({ children }: { children: React.ReactNode }) {
  const locale = useLocale() as AppLocale;
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryProvider>
        <RainbowKitProvider
          appInfo={{ appName: "ArbiGameFi", disclaimer: WalletDappHandoff }}
          // RainbowKit names the site's five languages the same way.
          locale={locale}
          modalSize="wide"
          showRecentTransactions={false}
          theme={walletModalTheme}
        >
          {children}
        </RainbowKitProvider>
      </QueryProvider>
    </WagmiProvider>
  );
}
