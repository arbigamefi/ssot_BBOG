import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../../../../i18n/locales/en/common.json";

const GAME_ID = `0x${"1".repeat(64)}`;
const ASSET = "0x0000000000000000000000000000000000000001";
const PLAYER = "0x0000000000000000000000000000000000000002";
const BANK = "0x0000000000000000000000000000000000000003";
const HUB = "0x00000000000000000000000000000000000000bb";
const TX = `0x${"a".repeat(64)}`;

const state = vi.hoisted(() => ({
  account: undefined as string | undefined,
  wrongNetwork: false,
  readOnly: false,
  bet: null as any,
  events: [] as any[],
  voidStatus: null as any,
  payable: 0n
}));
const calls = vi.hoisted(() => ({
  refund: vi.fn(),
  finalize: vi.fn(),
  voidBet: vi.fn(),
  claimPlayerPayable: vi.fn(),
  switchNetwork: vi.fn()
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => "/portfolio/activity/42" }));
vi.mock("../../../../../ssot/runtime", () => {
  const db = {
    bets: { get: async () => undefined },
    gameHubEvents: { where: () => ({ equals: () => ({ toArray: async () => state.events }) }) }
  };
  return { useSSOTRuntime: () => ({ db }) };
});
vi.mock("../../../../../ssot/sdk", () => ({
  useSSOTSDK: () => ({
    sdk: {
      account: state.account,
      release: { chainId: 84532, contracts: { gameHub: HUB } },
      gameHub: {
        getBet: async () => {
          if (!state.bet) throw new Error("provider text");
          return state.bet;
        },
        getVoidStatus: async () => {
          if (!state.voidStatus) throw new Error("no void status");
          return state.voidStatus;
        },
        refund: calls.refund,
        finalize: calls.finalize,
        voidBet: calls.voidBet
      },
      bank: {
        getPlayerPayable: async () => state.payable,
        claimPlayerPayable: calls.claimPlayerPayable
      }
    },
    ready: true,
    wrongNetwork: state.wrongNetwork,
    switchNetwork: calls.switchNetwork
  })
}));
vi.mock("../../../../../ssot/release/ReleaseProvider", () => ({
  useRelease: () => ({
    chainId: 84532,
    readOnly: state.readOnly,
    release: {
      contracts: { gameHub: HUB },
      assets: [{ address: ASSET, symbol: "USDC", decimals: 6 }],
      pools: [{ poolId: 1, asset: ASSET, bank: BANK, symbol: "USDC", decimals: 6 }],
      gamesMeta: [{ gameId: GAME_ID, slug: "dice", label: "Dice" }]
    }
  })
}));
vi.mock("@ssot/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
  toast: toastMock
}));

import { BetDetailPageClient } from "./pageClient";

function seed(overrides: Record<string, unknown> = {}) {
  state.bet = {
    betId: 42n,
    chainId: 84532,
    gameId: GAME_ID,
    asset: ASSET,
    bank: BANK,
    player: PLAYER,
    stake: 1_000_000n,
    vrfFeePaid: 10_000n,
    vrfFeeCharged: 0n,
    requestId: 0n,
    randomHash: `0x${"0".repeat(64)}`,
    state: "placed",
    placedAt: 1_765_000_000,
    ...overrides
  };
}

function event(eventName: string, args: Record<string, unknown> = {}, blockNumber = 100) {
  return {
    chainId: 84532,
    gameHub: HUB,
    blockNumber,
    txHash: TX,
    logIndex: 0,
    eventName,
    argsJson: JSON.stringify({ positionId: "42", ...args })
  };
}

function voidStatus(overrides: Record<string, unknown> = {}) {
  return {
    betId: 42n,
    voidable: false,
    eligibleAt: 1_765_604_800,
    inWindow: false,
    resultReceived: false,
    blockNumber: 1n,
    blockTimestamp: 1_765_000_000,
    ...overrides
  };
}

function show(betId = "42") {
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
        <BetDetailPageClient betId={betId} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

const sheet = async () => within(await screen.findByRole("article", { name: "Bet 42" }));

describe("BetDetailPageClient", () => {
  beforeEach(() => {
    state.account = PLAYER;
    state.wrongNetwork = false;
    state.readOnly = false;
    state.bet = null;
    state.events = [event("BetPlaced")];
    state.voidStatus = voidStatus();
    state.payable = 0n;
    for (const call of Object.values(calls)) {
      call.mockReset();
      call.mockResolvedValue({ ok: true, txHash: TX });
    }
    toastMock.success.mockReset();
    toastMock.error.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an open bet's stake and how far it has come", async () => {
    seed({ refundDeadline: Math.floor(Date.now() / 1000) + 3600 });
    show();
    const paper = await sheet();
    expect(paper.getByText("Dice")).toBeInTheDocument();
    expect(paper.getByText("1.00 USDC")).toBeInTheDocument();
    expect(paper.getByRole("status")).toHaveTextContent("Waiting for randomness");
    expect(await paper.findByText(/If no result arrives by/)).toBeInTheDocument();
    expect(paper.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the receipt" })).toBeNull();
    const steps = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(steps.some((text) => /Bet placed.*View transaction/.test(text ?? ""))).toBe(true);
    expect(steps.some((text) => /Bet settled.*Not yet/.test(text ?? ""))).toBe(true);
  });

  it("shows a settled bet's result and its proof, the fees in ETH", async () => {
    seed({
      state: "finalized",
      vrfFeePaid: 80_000_000_000_000n,
      vrfFeeCharged: 73_169_600_001_700n,
      requestId: 88900432683796515367687110441888685110385694721876547794792857014691553370968n,
      randomHash: "0xc1dd6522ffc33603f07c9f43cc35e6ad9f0fd8228b7715f072787026f04f5894",
      resolvedAt: 1_765_000_120
    });
    state.events.push(event("BetFinalized", { payoutNet: "1780000", refundAmount: "0" }, 120));
    show();
    const paper = await sheet();
    expect(await paper.findByText("1.78 USDC")).toBeInTheDocument();
    expect(paper.getByText("+0.78 USDC")).toBeInTheDocument();
    expect(screen.getByText("0.0000731696000017 ETH")).toBeInTheDocument();
    expect(screen.getByText("0xc1dd…5894")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the receipt" })).toHaveAttribute(
      "href",
      expect.stringContaining("/casino/receipt/84532/42")
    );
    expect(paper.queryByRole("button")).toBeNull();
  });

  it("says when a bet cannot be shown, without the provider's text", async () => {
    show();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Bet 42 cannot be shown" })
    ).toBeInTheDocument();
    expect(screen.queryByText(/provider text/)).toBeNull();
    cleanup();
    show("not-a-number");
    expect(
      screen.getByRole("heading", { level: 1, name: "Bet not-a-number cannot be shown" })
    ).toBeInTheDocument();
  });

  it("reports a clipboard that refuses", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("clipboard denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    seed();
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Copy: Player" }));
    expect(await screen.findByText("Copy failed")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(PLAYER);
  });

  describe("the refund", () => {
    it("opens once the result is late", async () => {
      seed({ refundDeadline: 1_765_000_000 });
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Refund the stake" }));
      await waitFor(() => expect(calls.refund).toHaveBeenCalledWith(42n));
      await waitFor(() => expect(toastMock.success).toHaveBeenCalled());
    });

    it("is gone once the result was received", async () => {
      state.voidStatus = voidStatus({ resultReceived: true, voidable: true });
      seed();
      show();
      expect(await screen.findByRole("button", { name: "Void and refund" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Refund the stake" })).toBeNull();
    });

    it("explains a refusal by its code, never the SDK's message", async () => {
      calls.refund.mockResolvedValue({
        ok: false,
        error: { code: "REFUND_NOT_READY", message: "raw SDK text", severity: "warning" }
      });
      seed();
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Refund the stake" }));
      await waitFor(() =>
        expect(toastMock.error).toHaveBeenCalledWith(
          "This bet cannot be refunded yet. The refund opens only if the draw has not arrived by the refund time."
        )
      );
    });

    it("needs a wallet on the right network, and a site that can send", async () => {
      seed();
      state.account = undefined;
      show();
      const paper = await sheet();
      expect(await paper.findByRole("button", { name: "Connect wallet" })).toBeInTheDocument();
      cleanup();
      state.account = PLAYER;
      state.wrongNetwork = true;
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Switch to Base Sepolia" }));
      expect(calls.switchNetwork).toHaveBeenCalled();
      cleanup();
      state.wrongNetwork = false;
      state.readOnly = true;
      show();
      expect(await screen.findByRole("button", { name: "Refund the stake" })).toBeDisabled();
    });
  });

  it("lets a player settle once the random number is there", async () => {
    seed({ state: "randomReady" });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Settle the bet" }));
    await waitFor(() => expect(calls.finalize).toHaveBeenCalledWith(42n));
    expect(screen.queryByRole("button", { name: "Refund the stake" })).toBeNull();
    expect(screen.queryByTestId("bet-void-status")).toBeNull();
  });

  describe("the void", () => {
    it("says when a stuck bet can be voided", async () => {
      state.voidStatus = voidStatus({ resultReceived: true });
      seed({ state: "randomReady" });
      show();
      expect(
        await screen.findByText("The result arrived, but this bet is not settled")
      ).toBeInTheDocument();
      const when = new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(1_765_604_800_000));
      expect(
        screen.getByText(
          `If settlement keeps failing, this bet can be voided and your stake returned from ${when}.`
        )
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Void and refund" })).toBeNull();
    });

    it("reports how it came out", async () => {
      state.voidStatus = voidStatus({ resultReceived: true, voidable: true });
      calls.voidBet.mockResolvedValue({ ok: true, txHash: TX, outcome: "voided" });
      seed({ state: "randomReady" });
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Void and refund" }));
      await waitFor(() => expect(calls.voidBet).toHaveBeenCalledWith(42n));
      await waitFor(() =>
        expect(toastMock.success).toHaveBeenCalledWith(
          "Bet voided. Your stake is now a claimable balance."
        )
      );
      expect(screen.getByText(/needs about 11 million gas/)).toBeInTheDocument();
    });

    it("explains one a smart wallet could not send", async () => {
      state.voidStatus = voidStatus({ resultReceived: true, voidable: true });
      calls.voidBet.mockResolvedValue({
        ok: false,
        error: { code: "VOID_GAS_TOO_LOW", message: "raw SDK text", severity: "error" }
      });
      seed({ state: "randomReady" });
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Void and refund" }));
      await waitFor(() =>
        expect(toastMock.error).toHaveBeenCalledWith(
          "Your wallet could not send the gas a void needs (about 11 million). The operator's keeper voids eligible bets too, so you can wait."
        )
      );
    });

    it("returned the stake, which is claimed on the spot", async () => {
      state.payable = 1_000_000n;
      seed({ state: "voided", requestId: 7n });
      state.events.push(event("BetVoided", { stake: "1000000" }, 130));
      show();
      const paper = await sheet();
      expect(paper.getByText("Returned to you")).toBeInTheDocument();
      expect(paper.getByText(/The randomness fee is not refunded/)).toBeInTheDocument();
      fireEvent.click(await paper.findByRole("button", { name: "Claim 1.00 USDC" }));
      await waitFor(() => expect(calls.claimPlayerPayable).toHaveBeenCalledWith(1, PLAYER));
    });
  });
});
