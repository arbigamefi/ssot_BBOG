import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../../../i18n/locales/en/common.json";

const ACCOUNT = "0x1111111111111111111111111111111111111111";
const USDC = "0x0000000000000000000000000000000000000001";
const USDT = "0x0000000000000000000000000000000000000003";
const usdcPool = { poolId: 1, asset: USDC, bank: USDC, symbol: "USDC", decimals: 6 };
const usdtPool = { poolId: 2, asset: USDT, bank: USDT, symbol: "USDT", decimals: 6 };

const state = vi.hoisted(() => ({
  pools: [] as any[],
  sdk: null as any,
  readOnly: false,
  wrongNetwork: false,
  switchNetwork: vi.fn()
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => "/portfolio/claims" }));
vi.mock("../../../../ssot/release/release-provider", () => ({
  useRelease: () => ({
    chainId: 84532,
    readOnly: state.readOnly,
    release: {
      assets: [
        { address: USDC, symbol: "USDC", decimals: 6 },
        { address: USDT, symbol: "USDT", decimals: 6 }
      ],
      pools: state.pools
    }
  })
}));
vi.mock("../../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({
    sdk: state.sdk,
    ready: true,
    wrongNetwork: state.wrongNetwork,
    switchNetwork: state.switchNetwork
  })
}));
vi.mock("../../../../components/toaster", () => ({ toast: toastMock }));

import { ClaimsPageClient } from "./pageClient";

const noRewards = { accrued: 0n, locked: 0n, holdback: 0n, holdbackReleasable: 0n };

function connect({
  payable = async () => 0n,
  rewards = async () => noRewards,
  fee = async () => 0n
}: {
  payable?: (poolId: number) => Promise<bigint>;
  rewards?: (poolId: number) => Promise<typeof noRewards>;
  fee?: () => Promise<bigint>;
} = {}) {
  const ok = { ok: true, txHash: `0x${"1".repeat(64)}` };
  state.sdk = {
    account: ACCOUNT,
    release: { chainId: 84532 },
    bank: {
      getPlayerPayable: vi.fn(payable),
      getXPBuckets: vi.fn(rewards),
      claimPlayerPayable: vi.fn().mockResolvedValue(ok),
      claimXPAccrued: vi.fn().mockResolvedValue(ok),
      syncXPHoldback: vi.fn().mockResolvedValue(ok)
    },
    vrfHub: {
      getRefundCredit: vi.fn(fee),
      claimRefundCredit: vi.fn().mockResolvedValue(ok)
    }
  };
  return state.sdk;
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
        <ClaimsPageClient />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const slip = () => screen.findByTestId("claim-slip");

describe("ClaimsPageClient", () => {
  afterEach(() => {
    cleanup();
    state.pools = [usdcPool];
    state.sdk = null;
    state.readOnly = false;
    state.wrongNetwork = false;
    vi.clearAllMocks();
  });
  state.pools = [usdcPool];

  it("asks for a wallet first", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Claims" })).toBeInTheDocument();
    expect(screen.getByText("Connect a wallet to see what it can claim.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect wallet" })).toBeInTheDocument();
    expect(screen.queryByTestId("claim-slip")).toBeNull();
  });

  it("claims what each pool owes the player, pool by pool", async () => {
    state.pools = [usdcPool, usdtPool];
    const sdk = connect({ payable: async (poolId) => (poolId === 2 ? 2_500_000n : 0n) });
    show();
    const paper = within(await slip());
    expect(await paper.findByText("Claimable balance (USDT, pool 2)")).toBeInTheDocument();
    fireEvent.click(await paper.findByRole("button", { name: "Claim 2.50 USDT" }));
    await waitFor(() => expect(sdk.bank.claimPlayerPayable).toHaveBeenCalledWith(2, ACCOUNT));
    await waitFor(() =>
      expect(toastMock.success).toHaveBeenCalledWith(
        "Claimed 2.50 USDT. It was paid to the player's wallet."
      )
    );
    // The other pool owes nothing, so it has no button.
    expect(paper.getAllByRole("button", { name: /^Claim/ })).toHaveLength(1);
  });

  it("says what a line is behind its tip", async () => {
    connect({});
    show();
    const paper = within(await slip());
    const tip = paper.getByRole("button", { name: "What Rewards means" });
    const note = paper.getByText(en.portfolio.claims.kinds.rewards.detail);
    expect(note).not.toBeVisible();
    fireEvent.click(tip);
    expect(note).toBeVisible();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(note).not.toBeVisible();
    expect(tip).toHaveFocus();
  });

  it("claims all the rewards in the pool's asset, and the fee refund in ETH", async () => {
    state.pools = [{ ...usdtPool, symbol: undefined, decimals: undefined }];
    const sdk = connect({
      rewards: async () => ({ ...noRewards, accrued: 5_000_000n }),
      fee: async () => 73_170_000_000_000n
    });
    show();
    const paper = within(await slip());
    fireEvent.click(await paper.findByRole("button", { name: "Claim 5.00 USDT" }));
    await waitFor(() =>
      expect(sdk.bank.claimXPAccrued).toHaveBeenCalledWith(2, 5_000_000n, ACCOUNT)
    );
    await waitFor(() =>
      expect(paper.getByRole("button", { name: "Claim 0.00007317 ETH" })).toBeEnabled()
    );
    fireEvent.click(paper.getByRole("button", { name: "Claim 0.00007317 ETH" }));
    await waitFor(() => expect(sdk.vrfHub.claimRefundCredit).toHaveBeenCalled());
  });

  it("keeps vesting and locked rewards apart from what can be claimed", async () => {
    const sdk = connect({
      rewards: async () => ({
        accrued: 0n,
        locked: 2_000_000n,
        holdback: 1_500_000n,
        holdbackReleasable: 750_000n
      })
    });
    show();
    const paper = within(await slip());
    expect(await paper.findByText("Not claimable yet")).toBeInTheDocument();
    expect(paper.getByText("1.50 USDC")).toBeInTheDocument();
    expect(paper.getByText("2.00 USDC")).toBeInTheDocument();
    expect(paper.queryByRole("button", { name: /^Claim/ })).toBeNull();
    fireEvent.click(paper.getByRole("button", { name: "Make 0.75 USDC claimable" }));
    await waitFor(() => expect(sdk.bank.syncXPHoldback).toHaveBeenCalledWith(1, ACCOUNT));
  });

  it("never reads a failed balance as zero, nor shows the provider's text", async () => {
    const raw = "execution reverted: 0xdeadbeef (provider text)";
    connect({
      payable: async () => {
        throw new Error(raw);
      }
    });
    show();
    const paper = within(await slip());
    expect(await paper.findByText("Could not be read")).toBeInTheDocument();
    expect(screen.queryByText(/0xdeadbeef/)).toBeNull();
  });

  it("explains a failed claim by its code, never the SDK's message", async () => {
    const sdk = connect({ payable: async () => 1_000_000n });
    sdk.bank.claimPlayerPayable.mockResolvedValue({
      ok: false,
      error: { code: "TX_REVERTED", message: "raw SDK text", severity: "error" }
    });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Claim 1.00 USDC" }));
    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith(
        "The transaction failed on-chain and changed nothing, but gas was spent."
      )
    );
  });

  it("asks for the right network before any claim", async () => {
    state.wrongNetwork = true;
    connect({ payable: async () => 1_000_000n });
    show();
    expect(await screen.findByRole("button", { name: "Claim 1.00 USDC" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Switch to Base Sepolia" }));
    expect(state.switchNetwork).toHaveBeenCalled();
  });

  it("shows the balances but sends nothing while the site is read-only", async () => {
    state.readOnly = true;
    connect({ payable: async () => 1_000_000n });
    show();
    expect(await screen.findByRole("button", { name: "Claim 1.00 USDC" })).toBeDisabled();
    expect(screen.getByText(/Claims cannot be sent from this site right now/)).toBeInTheDocument();
  });
});
