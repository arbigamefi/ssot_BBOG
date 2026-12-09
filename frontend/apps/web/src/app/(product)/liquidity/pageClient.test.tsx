import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";

const ACCOUNT = "0x0000000000000000000000000000000000000007";
const BANK = "0x0000000000000000000000000000000000000002";
const VAULT = "0x0000000000000000000000000000000000000003";
const ASSET = "0x0000000000000000000000000000000000000001";
const state = {
  sdk: null as any,
  readOnly: false,
  depositsEnabled: true,
  wrongNetwork: false,
  switchNetwork: vi.fn()
};
const tx = { ok: true, txHash: "0x123" };
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key
}));
vi.mock("../../../ssot/release/release-provider", () => ({
  useRelease: () => ({
    chainId: 84532,
    readOnly: state.readOnly,
    release: {
      releaseDigest: "0x123",
      assets: [{ address: ASSET, symbol: "USDC", decimals: 6 }],
      pools: [
        {
          poolId: 1,
          domainId: 1,
          bank: BANK,
          vault: VAULT,
          asset: ASSET,
          symbol: "USDC",
          decimals: 6
        }
      ]
    }
  })
}));
vi.mock("../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({
    sdk: state.sdk,
    ready: true,
    wrongNetwork: state.wrongNetwork,
    switchNetwork: state.switchNetwork
  })
}));
vi.mock("../../../config/casino-access", () => ({
  isLpDepositEnabledForChain: () => state.depositsEnabled,
  getCasinoAccess: () => "testnet"
}));
vi.mock("../../../features/governance/governance-queue", () => ({ GovernanceQueue: () => null }));
vi.mock("../../../features/liquidity/use-provider-ledger", () => ({
  useProviderLedger: () => ({ entries: [], coverageComplete: true })
}));
vi.mock("../../../features/tx/use-tx-confirming", () => ({ useTxConfirming: () => false }));
vi.mock("../../../components/toaster", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { ComplianceProvider, useCompliance } from "../../../features/compliance";
import { LiquidityPageClient } from "./pageClient";

function position(overrides: Record<string, unknown> = {}) {
  return {
    poolId: 1,
    asset: ASSET,
    bank: BANK,
    vault: VAULT,
    depositId: 1099511627776n,
    owner: ACCOUNT,
    assets: 7_000_000n,
    withdrawAfter: 1_700_000_000n,
    maxPercent: 1_000_000_000_000n,
    maxAssets: 7_000_000n,
    status: "ready",
    snapshotTimestamp: 1_700_000_001n,
    updatedAtBlock: 10n,
    ...overrides
  };
}
function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    bank: BANK,
    vault: VAULT,
    L: 100_000_000n,
    K: 1_000_000n,
    P: 1_000_000n,
    R: 2_000_000n,
    G: 101_000_000n,
    lpFreeCapital: 99_000_000n,
    lpStatus: "ready",
    riskInPaused: false,
    poolActive: true,
    totalBetsHeld: 3n,
    totalTurnover: 0n,
    totalPayoutGross: 0n,
    updatedAtBlock: 10n,
    snapshotTimestamp: 1_700_000_001n,
    ...overrides
  };
}
let queryClient: QueryClient;
function mount(extra?: React.ReactNode) {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ComplianceProvider>
        <LiquidityPageClient />
        {extra}
      </ComplianceProvider>
    </QueryClientProvider>
  );
}
beforeEach(() => {
  state.readOnly = false;
  state.depositsEnabled = true;
  state.wrongNetwork = false;
  state.sdk = {
    account: ACCOUNT,
    bank: {
      getSnapshot: vi.fn().mockResolvedValue(snapshot()),
      getAssetBalance: vi.fn().mockResolvedValue(20_000_000n),
      getPlayerPayable: vi.fn().mockResolvedValue(0n),
      claimPlayerPayable: vi.fn().mockResolvedValue(tx)
    },
    vault: {
      getDeposits: vi.fn().mockResolvedValue({
        items: [position()],
        nftCount: 1n,
        complete: true,
        updatedAtBlock: 10n
      }),
      quoteWithdrawal: vi.fn().mockResolvedValue({
        position: position(),
        percent: 1_000_000_000_000n,
        assets: 7_000_000n,
        executable: true,
        closeOnly: false
      }),
      addDeposit: vi.fn().mockResolvedValue(tx),
      withdrawDeposit: vi.fn().mockResolvedValue(tx)
    }
  };
});
afterEach(() => {
  cleanup();
  queryClient?.clear();
  vi.clearAllMocks();
});

describe("liquidity page", () => {
  it("keeps the action disabled until its own pending execution finishes", async () => {
    let finish!: (value: typeof tx) => void;
    state.sdk.vault.addDeposit.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    mount();
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() => expect(state.sdk.vault.addDeposit).toHaveBeenCalledTimes(1));
    const waiting = screen.getByRole("button", { name: "liquidity.action.wallet" });
    expect(waiting).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^liquidity\.action\.deposit/ })).toBeNull();
    fireEvent.click(waiting);
    expect(state.sdk.vault.addDeposit).toHaveBeenCalledTimes(1);
    finish(tx);
    await waitFor(() => expect(screen.getByLabelText("liquidity.slip.amount")).toHaveValue(""));
  });
  it("shows a visitor let in only to withdraw the withdrawal, until they choose to deposit", () => {
    function Probe() {
      const { withdrawOnly, setWithdrawOnly } = useCompliance();
      return (
        <button type="button" onClick={() => setWithdrawOnly(true)}>
          {withdrawOnly ? "withdraw only" : "gated"}
        </button>
      );
    }
    mount(<Probe />);
    const tab = (mode: string) => screen.getByRole("tab", { name: `liquidity.slip.${mode}` });
    expect(tab("deposit")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "gated" }));
    expect(tab("withdraw")).toHaveAttribute("aria-selected", "true");
    fireEvent.click(tab("deposit"));
    expect(screen.getByRole("button", { name: "gated" })).toBeVisible();
  });
  it("deposits asset units through Vault", async () => {
    mount();
    await waitFor(() => expect(state.sdk.bank.getSnapshot).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1.25" } });
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.sdk.vault.addDeposit).toHaveBeenCalledWith(1, 1_250_000n, ACCOUNT)
    );
  });
  it("shows tree value, uses ONE for full withdrawal and refreshes after payment", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(screen.getAllByText("7 USDC").length).toBeGreaterThan(0);
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.sdk.vault.withdrawDeposit).toHaveBeenCalledWith(
        1,
        1099511627776n,
        1_000_000_000_000n
      )
    );
    // The signature follows a fresh quote, not the one on the page.
    expect(state.sdk.vault.quoteWithdrawal).toHaveBeenCalledWith(
      1,
      1099511627776n,
      1_000_000_000_000n
    );
  });
  it("keeps the deposits and the open withdrawal on the page while a newer block is read", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    // The next reads do not answer.
    let answer!: (page: unknown) => void;
    state.sdk.bank.getSnapshot.mockResolvedValue(snapshot({ updatedAtBlock: 11n }));
    state.sdk.vault.getDeposits.mockImplementation(
      () => new Promise((resolve) => (answer = resolve))
    );
    fireEvent.click(screen.getByRole("button", { name: "liquidity.slip.refresh" }));
    await waitFor(() => expect(answer).toBeTypeOf("function"));
    await waitFor(() => expect(state.sdk.bank.getSnapshot).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.queryByText("liquidity.loading")).toBeNull();
    expect(button).toBeInTheDocument();
    expect(button).not.toBeDisabled();
    answer({ items: [position({ assets: 8_000_000n, maxAssets: 8_000_000n })] });
    expect(await screen.findAllByText("8 USDC")).not.toHaveLength(0);
  });
  it("keeps the deposits on the page but closes the withdrawal when a later read fails", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    state.sdk.bank.getSnapshot.mockRejectedValue(new Error("RPC offline"));
    fireEvent.click(screen.getByRole("button", { name: "liquidity.slip.refresh" }));
    expect(await screen.findAllByText("liquidity.notice.unavailable")).not.toHaveLength(0);
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(button).toBeDisabled();
  });
  it("does not withdraw after current ownership changes during preflight", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    state.sdk.vault.quoteWithdrawal.mockResolvedValue({
      position: position({ owner: ASSET }),
      executable: true,
      assets: 7_000_000n
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.sdk.vault.quoteWithdrawal).toHaveBeenCalledWith(
        1,
        1099511627776n,
        1_000_000_000_000n
      )
    );
    expect(state.sdk.vault.withdrawDeposit).not.toHaveBeenCalled();
  });
  it.each(["unbookedResult", "invalidAccounting"])("blocks deposits on %s", async (lpStatus) => {
    state.sdk.bank.getSnapshot.mockResolvedValue(snapshot({ L: 1n, lpStatus }));
    mount();
    await screen.findByText(`liquidity.status.${lpStatus}`);
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    expect(screen.getByRole("button", { name: /^liquidity\.action\.deposit/ })).toBeDisabled();
    expect(state.sdk.vault.addDeposit).not.toHaveBeenCalled();
  });
  it("blocks deposits but keeps withdrawals open while the pool is paused", async () => {
    state.sdk.bank.getSnapshot.mockResolvedValue(snapshot({ L: 100_000_000n, riskInPaused: true }));
    mount();
    await screen.findByText("liquidity.notice.paused");
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    expect(screen.getByRole("button", { name: /^liquidity\.action\.deposit/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.sdk.vault.withdrawDeposit).toHaveBeenCalledWith(
        1,
        1099511627776n,
        1_000_000_000_000n
      )
    );
    expect(state.sdk.vault.addDeposit).not.toHaveBeenCalled();
  });
  it("treats a failed NFT read as unavailable instead of an empty wallet", async () => {
    state.sdk.vault.getDeposits.mockRejectedValue(new Error("RPC offline"));
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    await screen.findByText("liquidity.notice.unavailable");
    expect(screen.queryByText("liquidity.slip.empty")).toBeNull();
  });
  it("blocks an unavailable or mismatched authoritative Vault instead of showing an empty wallet", async () => {
    state.sdk.bank.getSnapshot.mockResolvedValue(snapshot({ vault: ASSET, L: 1n }));
    mount();
    expect(await screen.findAllByText("liquidity.notice.unavailable")).not.toHaveLength(0);
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    expect(screen.getByRole("button", { name: /^liquidity\.action\.deposit/ })).toBeDisabled();
    expect(state.sdk.vault.getDeposits).not.toHaveBeenCalled();
  });
  it("paginates NFT values without presenting the count as assets", async () => {
    const cursor = { nextIndex: 25n };
    state.sdk.vault.getDeposits
      .mockResolvedValueOnce({
        items: [position()],
        nftCount: 26n,
        complete: false,
        nextCursor: cursor,
        updatedAtBlock: 10n
      })
      .mockResolvedValue({
        items: [position({ depositId: 1099511627777n, assets: 3_000_000n })],
        nftCount: 26n,
        complete: true,
        updatedAtBlock: 10n
      });
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    fireEvent.click(await screen.findByRole("button", { name: "liquidity.loadMore" }));
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("radio")[1]!);
    expect(screen.getByTitle("3 USDC")).toBeTruthy();
    expect(state.sdk.vault.getDeposits).toHaveBeenCalledWith(1, ACCOUNT, {
      cursor,
      limit: 25
    });
    expect(screen.queryByText("26 USDC")).toBeNull();
  });
  it("leaves a player's own payable to Claims and never reads it here", async () => {
    mount();
    await waitFor(() => expect(state.sdk.bank.getSnapshot).toHaveBeenCalled());
    expect(state.sdk.bank.getPlayerPayable).not.toHaveBeenCalled();
  });
  it("takes deposits before betting starts and says when betting starts (ADR-0037 D1)", async () => {
    state.sdk.bank.getSnapshot.mockResolvedValue(
      snapshot({ L: 0n, poolActive: false, totalBetsHeld: 0n })
    );
    mount();
    expect(await screen.findByText("liquidity.bettingNotStarted")).toBeTruthy();
    expect(screen.queryByText("liquidity.notice.closed")).toBeNull();
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "2" } });
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(state.sdk.vault.addDeposit).toHaveBeenCalledWith(1, 2_000_000n, ACCOUNT)
    );
  });
  it("says new bets are stopped when a pool that took bets is inactive", async () => {
    state.sdk.bank.getSnapshot.mockResolvedValue(
      snapshot({ L: 1n, poolActive: false, totalBetsHeld: 5n })
    );
    mount();
    expect(await screen.findByText("liquidity.bettingStopped")).toBeTruthy();
  });
  it("shows deposit refusals by code, never the SDK's English message", async () => {
    state.sdk.vault.addDeposit.mockResolvedValue({
      ok: false,
      txHash: "0x0",
      error: {
        code: "DEPOSITS_PAUSED",
        message: "LP deposits are paused (SDK text)",
        severity: "warning"
      }
    });
    mount();
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const { toast } = await import("../../../components/toaster");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("app.txErrors.depositsPaused"));
  });
  it.each([
    ["1.2.3", "liquidity.notice.amount"],
    ["0", "liquidity.notice.amount"],
    ["20.000001", "liquidity.notice.balance"]
  ])("refuses the amount %s with copy and no deposit", async (value, copy) => {
    mount();
    await waitFor(() => expect(state.sdk.bank.getAssetBalance).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value } });
    expect(await screen.findByText(copy)).toBeTruthy();
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(state.sdk.vault.addDeposit).not.toHaveBeenCalled();
  });
  it("asks for a wallet, then for the pool's network, before it takes a deposit", async () => {
    state.sdk.account = undefined;
    mount();
    expect(
      await screen.findByRole("button", { name: "casino.table.action.connect" })
    ).toBeEnabled();
    cleanup();
    state.sdk.account = ACCOUNT;
    state.wrongNetwork = true;
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "casino.table.action.switchNetwork" })
    );
    expect(state.switchNetwork).toHaveBeenCalledTimes(1);
    expect(screen.getByText("liquidity.notice.network")).toBeTruthy();
  });
  it("closes deposits on the website switch and keeps withdrawals open", async () => {
    state.depositsEnabled = false;
    mount();
    expect(await screen.findByText("liquidity.notice.closed")).toBeTruthy();
    expect(screen.getByLabelText("liquidity.slip.amount")).toBeDisabled();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    const button = await screen.findByRole("button", { name: /^liquidity\.action\.withdraw/ });
    await waitFor(() => expect(button).not.toBeDisabled());
  });
  it.each(["coolingDown", "unbookedResult", "unavailable"])(
    "says why a withdrawal is blocked: %s",
    async (reason) => {
      state.sdk.vault.getDeposits.mockResolvedValue({
        items: [position({ status: reason, maxPercent: 0n, maxAssets: 0n })]
      });
      mount();
      fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
      expect(await screen.findByText(`liquidity.status.${reason}`)).toBeTruthy();
      expect(screen.getByRole("button", { name: /^liquidity\.action\.withdraw/ })).toBeDisabled();
    }
  );
  it("uses the most the pool can pay now", async () => {
    state.sdk.vault.getDeposits.mockResolvedValue({
      items: [position({ maxPercent: 123_456_789_012n, maxAssets: 864_197n })]
    });
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    expect(await screen.findByText("liquidity.status.insufficientFreeCapital")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "liquidity.slip.max" }));
    expect(screen.getByLabelText("liquidity.slip.percent")).toHaveValue("12.3456789012");
    expect(screen.getByRole("button", { name: /^liquidity\.action\.withdraw/ })).toBeEnabled();
  });
  it("offers to close an empty NFT", async () => {
    state.sdk.vault.getDeposits.mockResolvedValue({
      items: [position({ assets: 0n, maxAssets: 0n })]
    });
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "liquidity.slip.withdraw" }));
    expect(await screen.findByRole("button", { name: "liquidity.action.close" })).toBeEnabled();
  });
  it("shows an unexpected thrown error as generic copy", async () => {
    state.sdk.vault.addDeposit.mockRejectedValue(new Error("raw provider text 0xdeadbeef"));
    mount();
    fireEvent.change(screen.getByLabelText("liquidity.slip.amount"), { target: { value: "1" } });
    const button = screen.getByRole("button", { name: /^liquidity\.action\.deposit/ });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const { toast } = await import("../../../components/toaster");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("liquidity.toast.failed"));
    expect(toast.error).not.toHaveBeenCalledWith("raw provider text 0xdeadbeef");
  });
});
