import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../../i18n/locales/en/common.json";

const { USDC, GAME } = vi.hoisted(() => ({
  USDC: "0x0000000000000000000000000000000000000001",
  GAME: `0x${"7".repeat(64)}`
}));
const ACCOUNT = "0x1111111111111111111111111111111111111111";
const FRIEND = "0x2222222222222222222222222222222222222222";
const READY = "0x3333333333333333333333333333333333333333";
const WAITING = "0x4444444444444444444444444444444444444444";
const ZERO = "0x0000000000000000000000000000000000000000";

const state = vi.hoisted(() => ({
  hasRelease: true,
  readOnly: false,
  wrongNetwork: false,
  ref: null as string | null,
  sdk: null as any,
  bets: null as any,
  switchNetwork: vi.fn()
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const connectMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/rewards",
  useSearchParams: () => new URLSearchParams(state.ref ? { ref: state.ref } : {})
}));
vi.mock("../../../app-shell/wallet-connect-events", () => ({ requestWalletConnect: connectMock }));
vi.mock("../../../ssot/release/ReleaseProvider", () => {
  const release = {
    defaultHouseEdgeBps: 200,
    assets: [{ address: USDC, symbol: "USDC", decimals: 6 }],
    pools: [{ poolId: 1, asset: USDC, bank: USDC, symbol: "USDC", decimals: 6, domain: "CASINO" }],
    gamesMeta: [{ gameId: GAME, slug: "dice", label: "Dice" }]
  };
  return {
    useRelease: () => ({
      chainId: 84532,
      readOnly: state.readOnly,
      release: state.hasRelease ? release : null
    })
  };
});
vi.mock("../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({
    sdk: state.sdk,
    ready: true,
    wrongNetwork: state.wrongNetwork,
    switchNetwork: state.switchNetwork
  })
}));
vi.mock("@ssot/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
  toast: toastMock
}));

import { RewardsPageClient } from "./pageClient";

const ok = { ok: true, txHash: `0x${"1".repeat(64)}` };
const noRewards = { accrued: 0n, locked: 0n, holdback: 0n, holdbackReleasable: 0n };
const noBets = {
  rows: [],
  stats: { betCount: 0, settledCount: 0, turnover: "0", payout: "0", payoutGross: "0" }
};

function makeSdk(account?: string) {
  return {
    account,
    release: { chainId: 84532 },
    bank: {
      getPlayerPayable: vi.fn().mockResolvedValue(0n),
      getXPBuckets: vi.fn().mockResolvedValue(noRewards),
      getRewardRules: vi
        .fn()
        .mockResolvedValue({ unlockTurnover: 20_000_000n, vestingSeconds: 86_400n }),
      getLockedRewards: vi.fn().mockResolvedValue([]),
      unlockXPLocked: vi.fn().mockResolvedValue(ok)
    },
    vrfHub: { getRefundCredit: vi.fn().mockResolvedValue(0n) },
    referral: {
      referrerOf: vi.fn().mockResolvedValue(ZERO),
      bind: vi.fn().mockResolvedValue(ok),
      getRates: vi.fn().mockResolvedValue({
        playerBps: 1_000,
        referrerBps: 2_000,
        secondReferrerBps: 500,
        holdbackBps: 3_000
      })
    }
  };
}

function bet(betId: string, player: string, extra = {}) {
  return {
    chainId: 84532,
    gameHub: USDC,
    betId,
    player,
    gameId: GAME,
    asset: USDC,
    stake: "5000000",
    state: "finalized",
    payout: "0",
    payoutGross: "0",
    refundAmount: "0",
    updatedAt: 0,
    ...extra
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
        <RewardsPageClient />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const slip = () => within(screen.getByTestId("link-slip"));

describe("RewardsPageClient", () => {
  const copied = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    state.hasRelease = true;
    state.readOnly = false;
    state.wrongNetwork = false;
    state.ref = null;
    state.sdk = makeSdk();
    state.bets = noBets;
    copied.mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...window.navigator, clipboard: { writeText: copied } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: state.bets != null, json: async () => state.bets ?? {} }))
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("explains the offer without a wallet, at the rates the contracts give", async () => {
    show();
    expect(
      screen.getByRole("heading", { level: 1, name: "Refer players, share the house edge" })
    ).toBeInTheDocument();
    fireEvent.click(slip().getByRole("button", { name: "Connect wallet" }));
    expect(connectMock).toHaveBeenCalledOnce();

    const example = within(screen.getByTestId("reward-example"));
    const value = async (label: string) =>
      (await example.findByText(label)).parentElement!.querySelector("dd")!.textContent;
    expect(await value("Bet")).toBe("100.00 USDC");
    expect(await value("House edge, 2%")).toBe("2.00 USDC");
    expect(await value("You, 20%")).toBe("0.40 USDC");
    expect(await value("The player, 10%")).toBe("0.20 USDC");
    expect(await value("Whoever referred you, 5%")).toBe("0.10 USDC");
    expect(await value("Part of your reward that vests")).toBe("30%");
    expect(await value("Vests within")).toBe("24 hours");
    expect(await value("New players count after betting")).toBe("20.00 USDC");
    // A wallet's own sections wait for one, and its bets are not asked for.
    expect(screen.queryByRole("heading", { name: "Your rewards" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("invents no rates when they cannot be read", async () => {
    state.sdk.referral.getRates.mockRejectedValue(new Error("raw provider text"));
    show();
    const example = within(screen.getByTestId("reward-example"));
    expect(await example.findByRole("alert")).toHaveTextContent(en.app.txErrors.readFailed);
    expect(example.queryByText(/^You/)).toBeNull();
  });

  it("says that the page is unavailable without a release", () => {
    state.hasRelease = false;
    show();
    expect(screen.getByText("Not available on this chain.")).toBeInTheDocument();
    expect(screen.queryByTestId("link-slip")).toBeNull();
  });

  it("copies and shares a link to the lobby that carries the wallet", async () => {
    state.sdk = makeSdk(ACCOUNT);
    show();
    const link = `${window.location.origin}/casino?ref=${ACCOUNT}`;
    fireEvent.click(await slip().findByRole("button", { name: "Copy link" }));
    expect(await slip().findByText("Link copied.")).toBeInTheDocument();
    expect(copied).toHaveBeenCalledWith(link);
    for (const name of ["Telegram", "X"]) {
      const href = slip().getByRole("link", { name }).getAttribute("href")!;
      expect(new URL(href).searchParams.get("url")).toBe(link);
    }
    copied.mockRejectedValueOnce(new Error("denied"));
    fireEvent.click(slip().getByRole("button", { name: "Copy link" }));
    expect(await slip().findByText(/could not be copied/)).toBeInTheDocument();
  });

  it("offers to record the referrer whose link was opened, and explains a refusal", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.ref = FRIEND;
    state.sdk.referral.bind.mockResolvedValueOnce({ ok: false, error: { code: "INVALID_CONFIG" } });
    show();
    const button = await slip().findByRole("button", { name: "Set as my referrer" });
    fireEvent.click(button);
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith(en.rewards.slip.rejected));
    state.sdk.referral.referrerOf.mockResolvedValue(FRIEND);
    fireEvent.click(await slip().findByRole("button", { name: "Set as my referrer" }));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith(en.rewards.slip.bound));
    expect(state.sdk.referral.bind).toHaveBeenLastCalledWith(FRIEND);
    expect(await slip().findByText("0x2222…2222")).toBeInTheDocument();
    expect(slip().queryByRole("button", { name: "Set as my referrer" })).toBeNull();
  });

  it("does not offer a referrer to a wallet that has one, or while it is unknown", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.ref = FRIEND;
    state.sdk.referral.referrerOf.mockRejectedValue(new Error("raw provider text"));
    show();
    expect(await slip().findByText("Could not be read")).toBeInTheDocument();
    expect(slip().queryByRole("button", { name: "Set as my referrer" })).toBeNull();
  });

  it("switches the network before it records a referrer", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.ref = FRIEND;
    state.wrongNetwork = true;
    show();
    fireEvent.click(await slip().findByRole("button", { name: /^Switch to/ }));
    expect(state.switchNetwork).toHaveBeenCalledOnce();
    expect(slip().queryByRole("button", { name: "Set as my referrer" })).toBeNull();
  });

  it("shows what is claimable, vesting and locked, and unlocks what a player has freed", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.sdk.bank.getXPBuckets.mockResolvedValue({
      accrued: 4_200_000n,
      holdback: 1_500_000n,
      holdbackReleasable: 250_000n,
      locked: 900_000n
    });
    state.sdk.bank.getLockedRewards.mockResolvedValue([
      { player: READY, locked: 300_000n, turnover: 25_000_000n },
      { player: WAITING, locked: 400_000n, turnover: 12_000_000n }
    ]);
    state.bets = {
      rows: [bet("9", READY), bet("8", WAITING), bet("7", READY)],
      stats: { ...noBets.stats, betCount: 3, settledCount: 3, turnover: "37000000" }
    };
    show();
    const earned = within(await screen.findByRole("region", { name: "Your rewards" }));
    expect(await earned.findByText(/0\.25 USDC of it is ready/)).toBeInTheDocument();
    expect(earned.getByRole("link", { name: "Claim your rewards" })).toHaveAttribute(
      "href",
      "/portfolio/claims"
    );
    // One button: only the player past the threshold can be unlocked.
    fireEvent.click(await earned.findByRole("button", { name: "Unlock 0.30 USDC" }));
    await waitFor(() =>
      expect(state.sdk.bank.unlockXPLocked).toHaveBeenCalledWith(1, ACCOUNT, READY)
    );
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledOnce());
    expect(earned.getAllByRole("button")).toHaveLength(1);
    expect(earned.getByText("Bet 12.00 USDC of the 20.00 USDC needed")).toBeInTheDocument();
    expect(earned.getByText(/^0\.20 USDC comes from players/)).toBeInTheDocument();
    expect(state.sdk.bank.getLockedRewards).toHaveBeenCalledWith(1, ACCOUNT, [READY, WAITING]);
  });

  it("never shows a reward that could not be read as zero", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.sdk.bank.getXPBuckets.mockRejectedValue(new Error("raw provider text"));
    show();
    const earned = within(await screen.findByRole("region", { name: "Your rewards" }));
    expect(await earned.findByRole("alert")).toHaveTextContent(en.app.txErrors.readFailed);
    expect(earned.getAllByText("—")).toHaveLength(3);
  });

  it("lists referred bets with their receipts, without saying who won", async () => {
    state.sdk = makeSdk(ACCOUNT);
    state.bets = {
      rows: [bet("9", READY), bet("8", WAITING, { state: "placed" })],
      stats: { ...noBets.stats, betCount: 2, settledCount: 1, turnover: "5000000" }
    };
    show();
    const referred = within(await screen.findByRole("region", { name: "Bets you referred" }));
    const items = await referred.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByRole("link", { name: "Dice" }).getAttribute("href")).toContain(
      "/casino/receipt/84532/9"
    );
    expect(items[0]).toHaveTextContent("0x3333…3333");
    expect(items[0]).toHaveTextContent("Settled");
    expect(items[0]).not.toHaveTextContent("Lost");
    expect(within(items[1]!).queryByRole("link")).toBeNull();
  });

  it("tells no referred bets from an index that cannot be read", async () => {
    state.sdk = makeSdk(ACCOUNT);
    const { unmount } = show();
    expect(await screen.findByText(/^No referred bets yet/)).toBeInTheDocument();
    unmount();
    state.bets = { ...noBets, stats: null };
    show();
    expect(await screen.findByText(/^Referred bets cannot be read/)).toBeInTheDocument();
    cleanup();
    state.bets = null;
    show();
    expect(await screen.findByText(/^Referred bets cannot be read/)).toBeInTheDocument();
  });
});
