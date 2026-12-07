import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DomainBet } from "@ssot/ssot";

import { casinoRoundResult, useGameResolutionEffect } from "./resolution";

const TX = `0x${"bb".repeat(32)}` as const;

const baseBet: DomainBet = {
  betId: 7n,
  chainId: 84532,
  gameId: "0x1111111111111111111111111111111111111111111111111111111111111111",
  asset: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  bank: "0xbc9a8f34a416b6da463c634d63996c362e2c5f0a",
  player: "0xc8ec9920d573893e888db5d30b2b3b3824b1b684",
  stake: 10_000n,
  reserved: 20_000n,
  amountPerRoll: 10_000n,
  betCount: 1,
  stopGain: 0n,
  stopLoss: 0n,
  houseEdgeBps: 200,
  vrfFeePaid: 100n,
  vrfFeeCharged: 90n,
  vrfCallbackGasLimit: 320_000,
  requestId: 88n,
  randomHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  state: "finalized" as const,
  refundDeadline: 3601,
  placedAt: 1,
  resolvedAt: 2
};

const SETTLED = {
  kind: "settled" as const,
  settlement: { txHash: TX, payoutGross: 20_000n, payoutNet: 19_600n, refundAmount: 0n }
};

describe("casinoRoundResult", () => {
  it("carries the bet's facts and the proof, with how the payout was delivered", () => {
    const payment = { status: "payable" as const, amount: "19600" };
    expect(
      casinoRoundResult(baseBet, {
        kind: "settled",
        settlement: { ...SETTLED.settlement, payment }
      })
    ).toEqual({
      kind: "settled",
      betId: 7n,
      requestId: 88n,
      randomHash: baseBet.randomHash,
      stake: 10_000n,
      settlement: { ...SETTLED.settlement, payment }
    });
  });

  it.each(["refunded", "voided"] as const)("returns the stake of a %s bet", (kind) => {
    expect(
      casinoRoundResult({ ...baseBet, state: kind }, { kind, refund: { refundAmount: 10_000n } })
    ).toMatchObject({ kind, refund: { refundAmount: 10_000n } });
  });

  it.each([
    ["no proof", null],
    ["no payout", { kind: "settled" as const, settlement: { txHash: TX, refundAmount: 0n } }],
    ["no unused stake", { kind: "settled" as const, settlement: { payoutNet: 19_600n } }],
    ["no returned stake", { kind: "voided" as const, refund: { txHash: TX } }]
  ])("is not a result yet with %s", (_name, proof) => {
    expect(casinoRoundResult(baseBet, proof)).toBeNull();
  });
});

describe("useGameResolutionEffect", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function room(getTerminalProof: ReturnType<typeof vi.fn>, terminalBet: DomainBet = baseBet) {
    return {
      terminalBet,
      gameHub: { getTerminalProof },
      setIsPending: vi.fn(),
      setShowResult: vi.fn(),
      setResultProof: vi.fn(),
      reset: vi.fn()
    };
  }

  it("reads again until the proof is complete, then shows the result", async () => {
    vi.useFakeTimers();
    const getTerminalProof = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("RPC unavailable"))
      .mockResolvedValueOnce({ kind: "settled", settlement: { txHash: TX } })
      .mockResolvedValueOnce(SETTLED);
    const args = room(getTerminalProof);
    renderHook(() => useGameResolutionEffect(args));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(args.setIsPending).toHaveBeenCalledWith(true);
    for (const reads of [2, 3]) {
      await act(() => vi.advanceTimersByTimeAsync(1_500));
      expect(getTerminalProof).toHaveBeenCalledTimes(reads);
      expect(args.setShowResult).not.toHaveBeenCalled();
    }
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(getTerminalProof).toHaveBeenLastCalledWith(7n);
    expect(args.setShowResult).toHaveBeenCalledWith(true);
    expect(args.setIsPending).toHaveBeenLastCalledWith(false);
    expect(args.setResultProof).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "settled",
        settlement: expect.objectContaining({ payoutNet: 19_600n })
      })
    );
  });

  it("reads the proof while the table reveals, and shows it only once the table is done", async () => {
    const getTerminalProof = vi.fn().mockResolvedValue(SETTLED);
    const args = room(getTerminalProof);
    const { rerender } = renderHook(({ hold }) => useGameResolutionEffect({ ...args, hold }), {
      initialProps: { hold: true }
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(getTerminalProof).toHaveBeenCalledTimes(1);
    expect(args.reset).not.toHaveBeenCalled();
    expect(args.setResultProof).not.toHaveBeenCalled();
    expect(args.setShowResult).not.toHaveBeenCalled();

    rerender({ hold: false });
    expect(args.reset).toHaveBeenCalledTimes(1);
    expect(args.setShowResult).toHaveBeenCalledWith(true);
    expect(args.setResultProof).toHaveBeenCalledWith(expect.objectContaining({ kind: "settled" }));
    expect(getTerminalProof).toHaveBeenCalledTimes(1);
  });

  it("does not show a result again when the SDK changes", async () => {
    const args = room(vi.fn().mockResolvedValue(SETTLED));
    const next = { getTerminalProof: vi.fn().mockResolvedValue(SETTLED) };
    const { rerender } = renderHook(
      ({ gameHub }) => useGameResolutionEffect({ ...args, gameHub }),
      { initialProps: { gameHub: args.gameHub } }
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(args.setShowResult).toHaveBeenCalledTimes(1);
    rerender({ gameHub: next });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(next.getTerminalProof).not.toHaveBeenCalled();
    expect(args.setShowResult).toHaveBeenCalledTimes(1);
    expect(args.setIsPending).toHaveBeenLastCalledWith(false);
  });

  it("leaves an open bet alone", async () => {
    const args = room(vi.fn(), { ...baseBet, state: "randomReady" });
    renderHook(() => useGameResolutionEffect(args));
    expect(args.gameHub.getTerminalProof).not.toHaveBeenCalled();
    expect(args.reset).not.toHaveBeenCalled();
  });
});
