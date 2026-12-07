import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../../i18n/locales/en/common.json";

const ACCOUNT = "0xc8ec9920d573893e888db5d30b2b3b3824b1b684";
const USDC = "0x0000000000000000000000000000000000000001";
const WETH = "0x0000000000000000000000000000000000000002";
const GAME_ID = `0x${"1".repeat(64)}`;

const state = vi.hoisted(() => ({
  release: null as any,
  sdk: null as any,
  bets: { data: [] as any[], isLoading: false, error: null as unknown }
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/portfolio" }));
vi.mock("../../../ssot/release/ReleaseProvider", () => ({
  useRelease: () => ({ chainId: 84532, readOnly: false, release: state.release })
}));
vi.mock("../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({ sdk: state.sdk, ready: true, wrongNetwork: false })
}));
vi.mock("../../../features/betting/usePlayerBets", () => ({ usePlayerBets: () => state.bets }));
vi.mock("@ssot/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
  toast: { success: vi.fn(), error: vi.fn() }
}));

import { PortfolioPageClient } from "./pageClient";

function connect({
  complete = true,
  payable = async () => 0n,
  balance = async () => 37_920_000n
} = {}) {
  state.sdk = {
    account: ACCOUNT,
    release: { chainId: 84532 },
    bank: {
      getAssetBalance: vi.fn(balance),
      getPlayerPayable: vi.fn(payable),
      getXPBuckets: vi.fn(async () => ({
        accrued: 0n,
        locked: 0n,
        holdback: 0n,
        holdbackReleasable: 0n
      }))
    },
    vault: {
      getDeposits: vi.fn(async () => ({
        nftCount: complete ? 1n : 26n,
        complete,
        items: [{ assets: 10_000_000n }]
      }))
    },
    vrfHub: { getRefundCredit: vi.fn(async () => 0n) }
  };
}

function bet(betId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `84532:${betId}`,
    chainId: 84532,
    gameHub: "0x00000000000000000000000000000000000000bb",
    betId,
    state: "placed",
    gameId: GAME_ID,
    asset: USDC,
    stake: "2500000",
    updatedAt: 1_765_000_000_000,
    ...overrides
  };
}

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <QueryClientProvider client={client}>
        <PortfolioPageClient />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

/** The figure printed under a heading of "Your money". */
async function figure(title: string) {
  const heading = await screen.findByText(title);
  return heading.parentElement!;
}

describe("PortfolioPageClient", () => {
  beforeEach(() => {
    state.sdk = null;
    state.bets = { data: [], isLoading: false, error: null };
    state.release = {
      releaseDigest: "0x7ad0",
      assets: [
        { address: USDC, symbol: "USDC", decimals: 6 },
        { address: WETH, symbol: "WETH", decimals: 18 }
      ],
      gamesMeta: [{ gameId: GAME_ID, slug: "dice", label: "Dice" }],
      pools: [
        {
          poolId: 1,
          asset: USDC,
          bank: "0x0000000000000000000000000000000000000101",
          vault: "0x0000000000000000000000000000000000000201",
          symbol: "USDC",
          decimals: 6
        }
      ]
    };
  });
  afterEach(cleanup);

  it("asks for a wallet once, with nothing else on the page", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Portfolio" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Connect wallet" })).toHaveLength(1);
    expect(screen.queryByText("Your money")).toBeNull();
  });

  it("says so on a chain without a release, and asks for no wallet", () => {
    state.release = null;
    show();
    expect(screen.getByText("Unavailable on this chain.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect wallet" })).toBeNull();
  });

  it("prints the wallet, the deposits and the open stakes", async () => {
    connect();
    state.bets.data = [
      bet("42"),
      bet("41", { state: "finalized", payout: "0", refundAmount: "0" })
    ];
    show();
    expect(await figure("In your wallet")).toHaveTextContent("37.92 USDC");
    expect(await figure("In the house pool")).toHaveTextContent("10.00 USDC");
    const open = await figure("In open bets");
    expect(open).toHaveTextContent("2.50 USDC");
    expect(open).toHaveTextContent("1 bet is waiting for its result.");
  });

  it("shows no total for deposits it could not list in full", async () => {
    connect({ complete: false });
    show();
    const pool = await figure("In the house pool");
    expect(pool).toHaveTextContent("so no total is shown");
    expect(pool).not.toHaveTextContent("10.00");
  });

  it("does not call the open stakes zero while the bets cannot be read", async () => {
    connect();
    state.bets.error = new Error("provider text");
    show();
    const open = await figure("In open bets");
    expect(open).toHaveTextContent("—");
    expect(open).not.toHaveTextContent("0.00");
    expect(screen.getByText(/full list of bets cannot be read/)).toBeInTheDocument();
    expect(screen.queryByText(/provider text/)).toBeNull();
  });

  it("shows a failed balance read as copy, never as zero", async () => {
    connect({
      balance: async () => {
        throw new Error("provider text");
      }
    });
    show();
    expect(
      await screen.findByText(
        "This could not be read from the chain just now. It is not assumed to be zero; check again shortly."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText("In your wallet")).toBeNull();
    expect(screen.queryByText(/provider text/)).toBeNull();
  });

  it("sums up what waits to be claimed, and leads to it", async () => {
    connect({ payable: async () => 1_000_000n });
    show();
    const paper = within(await screen.findByTestId("claim-slip"));
    expect(await paper.findByText("1.00 USDC")).toBeInTheDocument();
    expect(paper.getByRole("link", { name: "Open claims" })).toHaveAttribute(
      "href",
      "/portfolio/claims"
    );
  });

  it("calls nothing claimable only when every balance was read", async () => {
    connect();
    const { unmount } = show();
    expect(await screen.findByText(/^Nothing to claim/)).toBeInTheDocument();
    unmount();
    connect({
      payable: async () => {
        throw new Error("offline");
      }
    });
    show();
    expect(await screen.findByText(/there may be more to claim/)).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing to claim/)).toBeNull();
  });

  it("prints the six newest bets and leads to the rest", async () => {
    connect();
    state.bets.data = Array.from({ length: 8 }, (_, index) => bet(String(50 - index)));
    show();
    const recent = within(
      (await screen.findByRole("heading", { name: "Latest bets" })).closest("section")!
    );
    expect(recent.getAllByRole("listitem")).toHaveLength(6);
    expect(recent.getByRole("link", { name: "See all bets" })).toHaveAttribute(
      "href",
      "/portfolio/activity"
    );
  });
});
