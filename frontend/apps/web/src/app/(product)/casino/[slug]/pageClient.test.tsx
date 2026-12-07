import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../../i18n/locales/en/common.json";

const state = {
  release: null as any,
  chainId: 84532,
  bets: [] as any[],
  betsLoading: false,
  betsError: null as Error | null,
  account: null as string | null,
  sdkExtra: null as Record<string, unknown> | null
};

vi.mock("next/navigation", () => ({
  usePathname: () => "/casino/dice",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams()
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

vi.mock("../../../../ssot/release/release-provider", () => ({
  useRelease: () => ({
    release: state.release,
    chainId: state.chainId
  })
}));

vi.mock("../../../../features/betting/use-recent-bets", () => ({
  useRecentBets: () => ({
    data: state.bets,
    isLoading: state.betsLoading,
    error: state.betsError
  })
}));

vi.mock("../../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({
    // A real SDK keeps its identity across renders.
    sdk: state.sdkExtra ?? (state.account ? { account: state.account } : null)
  })
}));

vi.mock("../../../../app-shell/wallet-entry-context", () => ({
  useConnectModal: () => ({
    openConnectModal: vi.fn()
  })
}));

import type { GameSlug } from "../../../../features/casino/games";
import { GamePageClient } from "./pageClient";

const MOCK_RELEASE = {
  name: "Base Sepolia",
  releaseDigest: "0xdeadbeefcafefeed",
  contracts: {
    gameHub: "0x1234567890abcdef1234567890abcdef12345678"
  },
  assets: [
    {
      symbol: "USDC",
      decimals: 6,
      address: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
      bank: "0x49b9dc94d98c3d78224ca37abf05ec09af7c50ff"
    }
  ],
  pools: [
    {
      asset: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
      bank: "0x49b9dc94d98c3d78224ca37abf05ec09af7c50ff",
      decimals: 6,
      domain: "Casino",
      domainId: 1,
      poolId: 1,
      symbol: "USDC"
    }
  ],
  gamesMeta: [
    {
      gameId: "0x8d8e6987fb3617c00abdd68d6c1f7eac28b7f9f96b25367e9b65dacaa0914a8b",
      slug: "dice",
      label: "Dice",
      module: "0x8fb66ccc25d07b252d282be646d24444c062c667",
      paramsEncoding: "abi.encode(uint8 cap)"
    },
    {
      gameId: "0x2d2e6987fb3617c00abdd68d6c1f7eac28b7f9f96b25367e9b65dacaa0914aaa",
      slug: "roulette",
      label: "Roulette",
      module: "0x1111111111111111111111111111111111111111",
      paramsEncoding: "abi.encode(uint8 kind, uint40 payload)"
    },
    {
      gameId: "0x3333333333333333333333333333333333333333333333333333333333333333",
      slug: "coin-toss",
      label: "Coin Toss",
      module: "0x3333333333333333333333333333333333333333",
      paramsEncoding: "abi.encode(bool isHeads)"
    },
    {
      gameId: "0x4444444444444444444444444444444444444444444444444444444444444444",
      slug: "baccarat",
      label: "Baccarat",
      module: "0x4444444444444444444444444444444444444444",
      paramsEncoding: "abi.encode(uint8 side)"
    },
    {
      gameId: "0x5555555555555555555555555555555555555555555555555555555555555555",
      slug: "sic-bo",
      label: "Sic Bo",
      module: "0x5555555555555555555555555555555555555555",
      paramsEncoding: "abi.encode(uint8 kind, uint8 value)"
    }
  ]
};

const MOCK_BETS = [
  {
    id: "84532:1",
    betId: "1",
    state: "placed",
    player: "0x1111111111111111111111111111111111111111",
    updatedAt: Date.now() - 60_000,
    lastTxHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  }
];

// The app provides a query client.
function renderRoom(slug: GameSlug) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <QueryClientProvider client={queryClient}>
        <GamePageClient slug={slug} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

describe("GamePageClient", () => {
  afterEach(() => {
    cleanup();
    state.release = null;
    state.bets = [];
    state.betsLoading = false;
    state.betsError = null;
    state.account = null;
    state.sdkExtra = null;
  });

  it("shows placeholder when release is unavailable", () => {
    state.release = null;
    renderRoom("dice");
    expect(screen.getByRole("heading", { name: "Game not found" })).toBeDefined();
  });

  it("labels the room testnet on an open test chain and drops the strip on an open main chain", async () => {
    vi.stubEnv("NEXT_PUBLIC_CASINO_RISK_IN_ENABLED", "true");
    state.release = MOCK_RELEASE;
    const { unmount } = renderRoom("sic-bo");
    expect(
      await screen.findByText("Base Sepolia test network. Test USDC has no value.")
    ).toBeDefined();
    expect(screen.queryByText("Preview. Betting isn't open yet.")).toBeNull();
    unmount();

    state.chainId = 8453;
    renderRoom("sic-bo");
    expect(await screen.findByRole("heading", { level: 1, name: "Sic bo" })).toBeDefined();
    expect(screen.queryByText("Base Sepolia test network. Test USDC has no value.")).toBeNull();
    state.chainId = 84532;
    vi.unstubAllEnvs();
  });

  it("renders dice", async () => {
    state.release = MOCK_RELEASE;
    state.bets = MOCK_BETS;

    renderRoom("dice");

    // Each room loads as its own chunk.
    expect(await screen.findByRole("heading", { level: 1, name: "Dice" })).toBeDefined();
    expect(screen.getByText("Preview. Betting isn't open yet.")).toBeDefined();
    expect(screen.getByRole("article", { name: "Bet slip" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Join on Telegram" }).getAttribute("href")).toBe(
      "https://t.me/arbigamefi"
    );
  });

  it.each([
    ["roulette", "Roulette"],
    ["coin-toss", "Coin toss"],
    ["baccarat", "Baccarat"],
    ["sic-bo", "Sic bo"]
  ] as const)("renders %s", async (slug, title) => {
    state.release = MOCK_RELEASE;
    renderRoom(slug);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeDefined();
    expect(screen.getByRole("article", { name: "Bet slip" })).toBeDefined();
  });

  it("shows placeholder when slug is not present in release", () => {
    state.release = MOCK_RELEASE;
    renderRoom("keno");
    expect(screen.getByRole("heading", { name: "Game not found" })).toBeDefined();
  });

  it("shows a disabled game as closed, without a bet panel", async () => {
    state.release = MOCK_RELEASE;
    state.account = "0x1111111111111111111111111111111111111111";
    state.sdkExtra = {
      account: state.account,
      release: { chainId: 84532 },
      gameHub: {
        getGameConfig: vi.fn().mockResolvedValue({
          gameId: MOCK_RELEASE.gamesMeta[0]!.gameId,
          module: MOCK_RELEASE.gamesMeta[0]!.module,
          maxBetCount: 25,
          houseEdgeBps: 200,
          callbackGasLimit: 2_447_746,
          disabled: true
        }),
        quoteVRFFee: vi.fn()
      }
    };

    renderRoom("dice");

    expect(await screen.findByTestId("game-closed")).toBeDefined();
    expect(screen.getByText("Dice is closed.")).toBeDefined();
    expect(
      screen.getByText(
        "Bets placed before it closed still settle, and their receipts stay available."
      )
    ).toBeDefined();
    expect(screen.getByRole("link", { name: "View your bets" }).getAttribute("href")).toBe(
      "/portfolio/activity"
    );
    expect(screen.queryByRole("article", { name: "Bet slip" })).toBeNull();
  });
});
