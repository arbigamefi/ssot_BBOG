import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { DomainBet } from "@ssot/ssot";

import { casinoRoundResult, useResult } from "./use-result";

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

describe("useResult", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  function setup(getTerminalProof: ReturnType<typeof vi.fn>, hold = false) {
    return renderHook(useResult, {
      initialProps: { bet: baseBet as DomainBet | null, hold, gameHub: { getTerminalProof } }
    });
  }

  it("reads again until the proof is complete", async () => {
    const getTerminalProof = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ kind: "settled", settlement: { txHash: TX } })
      .mockResolvedValueOnce(SETTLED);
    const { result } = setup(getTerminalProof);
    await pass(3 * 1_500 - 1);
    expect(result.current).toBeNull();
    await pass(1);
    expect(getTerminalProof).toHaveBeenLastCalledWith(7n);
    expect(result.current).toMatchObject({ kind: "settled", settlement: { payoutNet: 19_600n } });
  });

  it("reads while the table shows the number, and tells once it has", async () => {
    const getTerminalProof = vi.fn().mockResolvedValue(SETTLED);
    const { result, rerender } = setup(getTerminalProof, true);
    await pass(0);
    expect(result.current).toBeNull();
    // Another wallet's SDK reads nothing again.
    const other = { getTerminalProof: vi.fn() };
    rerender({ bet: baseBet, hold: false, gameHub: other });
    expect(result.current).toMatchObject({ kind: "settled" });
    expect(getTerminalProof).toHaveBeenCalledOnce();
    expect(other.getTerminalProof).not.toHaveBeenCalled();
  });

  it("goes with its bet", async () => {
    const gameHub = { getTerminalProof: vi.fn().mockResolvedValue(SETTLED) };
    const { result, rerender } = setup(gameHub.getTerminalProof);
    await pass(0);
    expect(result.current).not.toBeNull();
    rerender({ bet: null, hold: false, gameHub });
    expect(result.current).toBeNull();
  });
});
