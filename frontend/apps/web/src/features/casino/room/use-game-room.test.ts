import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainBet } from "@ssot/ssot";

const TX = `0x${"ab".repeat(32)}`;

const chain = vi.hoisted(() => ({
  gameHub: {
    getGameConfig: vi.fn(),
    quoteVRFFee: vi.fn(),
    planPlaceBet: vi.fn(),
    executePlan: vi.fn(),
    getBet: vi.fn(),
    getVoidStatus: vi.fn(),
    getTerminalProof: vi.fn()
  },
  bank: { getSnapshot: vi.fn(), getOpenHolds: vi.fn(), getAssetBalance: vi.fn() },
  outcome: vi.fn(),
  recentBets: { data: [] as Array<{ betId: string }>, status: "success", refetch: vi.fn() },
  bettingOpen: true
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("../../../app-shell/rpc", () => ({ resolvePublicWsRpcUrl: () => undefined }));
vi.mock("../../../app-shell/casino-access", () => ({
  isCasinoRiskInEnabledForChain: () => chain.bettingOpen
}));
vi.mock("../../../ssot/sdk", () => {
  const { bank, gameHub } = chain;
  const sdk = {
    account: "0x5Ea1000000000000000000000000000000007C04",
    release: { chainId: 84532 },
    bank,
    gameHub
  };
  return { useSSOTSDK: () => ({ sdk }) };
});
vi.mock("../../betting/useRecentBets", () => ({ useRecentBets: () => chain.recentBets }));
vi.mock("./outcome", () => ({ readCasinoOutcome: chain.outcome }));

import { dice } from "../dice/dice-game";
import { useGameRoom } from "./use-game-room";
import type { RoomSetup } from "./use-room-setup";

const setup = {
  chainId: 84532,
  release: { chainId: 84532, defaultHouseEdgeBps: 200 },
  meta: { slug: "dice", label: "Dice", gameId: `0x${"11".repeat(32)}`, maxBetCount: 25 },
  pool: {
    poolId: 1,
    asset: { address: `0x${"22".repeat(20)}`, decimals: 6, symbol: "USDC" }
  }
} as unknown as RoomSetup;

const openBet = { betId: 7n, state: "placed", placedAt: 0, refundDeadline: 0, betCount: 1 };
const win = { kind: "dice", netResult: 960_000n, playerOwed: 1_960_000n };

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const bet = (state: DomainBet["state"]) =>
  chain.gameHub.getBet.mockResolvedValue({ ...openBet, state });

async function open() {
  const hook = renderHook(() => useGameRoom(dice, setup));
  await pass(0);
  return hook.result;
}
async function openAndPlace() {
  const room = await open();
  await act(async () => room.current.placeBet());
  return room;
}

describe("useGameRoom", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const { bank, gameHub } = chain;
    for (const read of [...Object.values(bank), ...Object.values(gameHub), chain.outcome])
      read.mockReset();
    chain.bettingOpen = true;
    chain.recentBets.data = [{ betId: "7" }, { betId: "6" }];
    gameHub.getGameConfig.mockResolvedValue({ houseEdgeBps: 300, maxBetCount: 20 });
    gameHub.quoteVRFFee.mockResolvedValue(100n);
    gameHub.planPlaceBet.mockResolvedValue({ preview: { needsApproval: false } });
    gameHub.executePlan.mockResolvedValue({ placeBetTx: { ok: true, txHash: TX }, betId: 7n });
    gameHub.getVoidStatus.mockResolvedValue({ resultReceived: true });
    gameHub.getTerminalProof.mockResolvedValue({
      kind: "settled",
      settlement: { payoutNet: 1_960_000n, refundAmount: 0n }
    });
    bank.getSnapshot.mockResolvedValue({
      L: 1_000_000_000n,
      G: 1_000_000_000n,
      R: 0n,
      minBetAmount: 10_000n,
      openHolds: 0n,
      maxOpenHolds: 128n,
      accountingValid: true,
      riskInPaused: false,
      poolActive: true,
      riskReserveBps: 1000
    });
    bank.getOpenHolds.mockResolvedValue({ open: 0n, max: 2n });
    bank.getAssetBalance.mockResolvedValue(10_000_000n);
    chain.outcome.mockResolvedValue(win);
    bet("placed");
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("opens on one round of 1 USDC, with the release's terms until the chain's are read", async () => {
    const { result } = renderHook(() => useGameRoom(dice, setup));
    expect(result.current).toMatchObject({
      bet: { direction: "under", line: 50 },
      stake: "1",
      rounds: 1,
      symbol: "USDC",
      houseEdgeBps: 200,
      maxRounds: 25,
      availability: "loading",
      busy: false,
      phase: "idle"
    });
    await pass(0);
    expect(result.current).toMatchObject({
      houseEdgeBps: 300,
      maxRounds: 20,
      fee: 150n,
      minStake: 10_000n,
      poolMaxStake: 818_181_819n,
      balance: 10_000_000n,
      availability: "ready"
    });
  });

  it.each([
    [
      "the player has the most bets open",
      () => chain.bank.getOpenHolds.mockResolvedValue({ open: 2n, max: 2n })
    ],
    [
      "the pool cannot be read",
      () => chain.bank.getSnapshot.mockRejectedValue(new Error("offline"))
    ],
    [
      "the fee cannot be read",
      () => chain.gameHub.quoteVRFFee.mockRejectedValue(new Error("offline"))
    ],
    ["betting is closed", () => void (chain.bettingOpen = false)]
  ])("places no bet while %s", async (_, arrange) => {
    arrange();
    await openAndPlace();
    expect(chain.gameHub.planPlaceBet).not.toHaveBeenCalled();
  });

  it("is closed for good once the game is disabled", async () => {
    chain.gameHub.getGameConfig.mockResolvedValue({
      houseEdgeBps: 300,
      maxBetCount: 20,
      disabled: true
    });
    expect((await open()).current.closed).toBe(true);
  });

  it("places the bet at the house edge it read, and waits for its number", async () => {
    const room = await openAndPlace();
    expect(chain.gameHub.planPlaceBet).toHaveBeenCalledWith(
      expect.objectContaining({ stake: 1_000_000n, maxHouseEdgeBps: 300 })
    );
    expect(room.current).toMatchObject({ busy: true, phase: "waiting", openBetId: 7n });
  });

  it("lets nothing tell the result before the table has shown it", async () => {
    const room = await openAndPlace();
    chain.bank.getAssetBalance.mockResolvedValue(9_000_000n);
    await pass(10_000);
    expect(room.current.balance).toBe(9_000_000n);
    chain.bank.getAssetBalance.mockResolvedValue(10_960_000n);
    bet("finalized");
    await pass(2_000);
    expect(room.current).toMatchObject({ phase: "revealing", outcome: win, result: null });
    await pass(1_000);
    expect(room.current.balance).toBe(9_000_000n);
    expect(room.current.recentBets).toEqual([{ betId: "6" }]);

    act(() => room.current.finishReveal());
    await pass(0);
    expect(room.current).toMatchObject({ phase: "done", busy: true, stage: "revealed" });
    expect(room.current.result).toMatchObject({ kind: "settled", betId: 7n });
    expect(room.current.balance).toBe(10_960_000n);
    expect(room.current.recentBets).toHaveLength(2);
  });

  it("clears the receipt, or plays the same bet again", async () => {
    bet("finalized");
    const room = await openAndPlace();
    await pass(0);
    act(() => room.current.finishReveal());
    await pass(0);
    bet("placed");
    await act(async () => room.current.playAgain());
    expect(chain.gameHub.planPlaceBet).toHaveBeenCalledTimes(2);
    expect(room.current).toMatchObject({ busy: true, result: null, outcome: null });

    bet("refunded");
    await pass(2_000);
    expect(room.current.phase).toBe("done");
    act(() => room.current.closeResult());
    expect(room.current).toMatchObject({ busy: false, phase: "idle", result: null });
    expect(chain.gameHub.planPlaceBet).toHaveBeenCalledTimes(2);
  });

  it("goes on without a bet whose number cannot be booked", async () => {
    chain.gameHub.getBet.mockResolvedValue({ ...openBet, placedAt: 1 });
    const room = await openAndPlace();
    await pass(0);
    expect(room.current).toMatchObject({ busy: false, phase: "idle", unbooked: [7n] });
  });

  it("keeps the slip while a refund is offered", async () => {
    chain.gameHub.getVoidStatus.mockResolvedValue({ resultReceived: false });
    chain.gameHub.getBet.mockResolvedValue({ ...openBet, placedAt: 1, refundDeadline: 2 });
    const room = await openAndPlace();
    await pass(0);
    expect(room.current).toMatchObject({ busy: true, phase: "refundable" });
    expect(room.current.refund).toBeDefined();
  });

  it("looks for the bet when its transaction did not say which it is", async () => {
    chain.gameHub.executePlan.mockResolvedValue({ placeBetTx: { ok: true, txHash: TX } });
    const room = await openAndPlace();
    expect(room.current).toMatchObject({ busy: true, phase: "placing" });
    expect(room.current.checkTransaction).toBeDefined();
  });
});
