import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../../../i18n/locales/en/common.json";

const USDC = "0x0000000000000000000000000000000000000001";
const GAME_ID = `0x${"1".repeat(64)}`;

const state = vi.hoisted(() => ({
  account: undefined as string | undefined,
  bets: { data: [] as any[], isLoading: false, error: null as unknown }
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/portfolio/activity" }));
vi.mock("../../../../ssot/release/release-provider", () => ({
  useRelease: () => ({
    chainId: 84532,
    release: {
      assets: [{ address: USDC, symbol: "USDC", decimals: 6 }],
      gamesMeta: [{ gameId: GAME_ID, slug: "dice", label: "Dice" }]
    }
  })
}));
vi.mock("../../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({ sdk: { account: state.account } })
}));
vi.mock("../../../../features/betting/use-player-bets", () => ({
  usePlayerBets: () => state.bets
}));

import { PortfolioActivityPageClient } from "./pageClient";

function bet(betId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `84532:${betId}`,
    chainId: 84532,
    gameHub: "0x00000000000000000000000000000000000000bb",
    betId,
    state: "finalized",
    gameId: GAME_ID,
    asset: USDC,
    stake: "1000000",
    payout: "1960000",
    refundAmount: "0",
    updatedAt: 1_765_000_000_000,
    ...overrides
  };
}

function show(bets: any[], rest: Partial<typeof state.bets> = {}) {
  state.account = "0x1111111111111111111111111111111111111111";
  state.bets = { data: bets, isLoading: false, error: null, ...rest };
  return page();
}

function page() {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <PortfolioActivityPageClient />
    </NextIntlClientProvider>
  );
}

const rows = () => screen.queryAllByRole("link", { name: /Bet \d+/ });

describe("PortfolioActivityPageClient", () => {
  afterEach(() => {
    cleanup();
    state.account = undefined;
  });

  it("asks for a wallet", () => {
    page();
    expect(screen.getByRole("heading", { level: 1, name: "Your bets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect wallet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();
  });

  it("lists each bet with its stake, net result and status", () => {
    show([
      bet("42"),
      bet("41", { payout: "0" }),
      bet("40", { state: "placed", payout: undefined, refundAmount: undefined })
    ]);
    const [won, lost, open] = rows();
    expect(won).toHaveTextContent(/Dice.*1\.00 USDC.*\+0\.96 USDC.*Won/);
    expect(won).toHaveAttribute("href", expect.stringContaining("/casino/receipt/84532/42"));
    expect(lost).toHaveTextContent(/−1\.00 USDC.*Lost/);
    expect(open).toHaveTextContent(/—.*Waiting for randomness/);
    expect(open).toHaveAttribute("href", "/portfolio/activity/40?chainId=84532");
  });

  it("reads a timeout refund like a void: the returned stake, never a loss", () => {
    show([
      bet("42", { state: "refunded", payout: "0", refundAmount: "1000000" }),
      bet("43", { state: "voided", payout: "0", refundAmount: "1000000" }),
      bet("44", { payout: "0" })
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Returned" }));
    expect(rows()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Lost" }));
    expect(rows()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Won" }));
    expect(screen.getByText("No bets like that.")).toBeInTheDocument();
  });

  it("counts the open bets on their filter", () => {
    show([bet("42", { state: "placed" }), bet("41")]);
    fireEvent.click(screen.getByRole("button", { name: "Open (1)" }));
    expect(rows()).toHaveLength(1);
  });

  it("shows fifty at a time", () => {
    show(Array.from({ length: 60 }, (_, index) => bet(String(100 - index))));
    expect(rows()).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rows()).toHaveLength(60);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("tells loading, an empty wallet and a failed index apart", () => {
    show([], { isLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Reading your bets…");
    cleanup();
    show([]);
    expect(screen.getByText(/This wallet has no bets here yet/)).toBeInTheDocument();
    cleanup();
    show([], { error: new Error("provider text") });
    expect(screen.getByRole("alert")).toHaveTextContent("cannot be read right now");
    expect(screen.queryByText(/no bets here yet/)).toBeNull();
    expect(screen.queryByText(/provider text/)).toBeNull();
  });
});
