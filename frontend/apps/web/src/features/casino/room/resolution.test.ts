import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { DomainBet } from "@ssot/ssot";

import {
  buildCasinoRoundResult,
  isTerminalDomainBet,
  isCasinoTerminalRoundResult,
  useGameResolutionEffect,
  resolveCasinoTerminalProof
} from "./resolution";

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

describe("game room resolution helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks finalized, refunded and voided chain bets as terminal", () => {
    expect(isTerminalDomainBet(baseBet)).toBe(true);
    expect(isTerminalDomainBet({ ...baseBet, state: "refunded" })).toBe(true);
    expect(isTerminalDomainBet({ ...baseBet, state: "voided" })).toBe(true);
    expect(isTerminalDomainBet({ ...baseBet, state: "randomReady" })).toBe(false);
    expect(isTerminalDomainBet({ ...baseBet, state: "placed" })).toBe(false);
  });

  it("builds a voided result only once the returned stake is proven", () => {
    const voidedBet = { ...baseBet, state: "voided" as const };
    expect(buildCasinoRoundResult({ bet: voidedBet })).toMatchObject({ kind: "indexing" });
    const result = buildCasinoRoundResult({
      bet: voidedBet,
      refund: { refundAmount: 10_000n, txHash: `0x${"dd".repeat(32)}` }
    });
    expect(result).toMatchObject({ kind: "voided", refund: { refundAmount: 10_000n } });
    expect(isCasinoTerminalRoundResult(result)).toBe(true);
  });

  it("keeps indexed void proof and adds payment evidence from the same transaction", async () => {
    const txHash = `0x${"ee".repeat(32)}` as const;
    const payment = { status: "payable" as const, amount: "10000" };
    const proof = await resolveCasinoTerminalProof({
      terminalBet: { ...baseBet, state: "voided" },
      recentBets: [{ betId: "7", state: "voided", lastTxHash: txHash }],
      db: {
        gameHubEvents: {
          where: () => ({
            equals: () => ({
              toArray: async () => [
                {
                  eventName: "BetVoided",
                  txHash,
                  argsJson: JSON.stringify({ positionId: "7", stake: "10000" })
                }
              ]
            })
          })
        }
      } as any,
      gameHub: {
        getTerminalProof: vi
          .fn()
          .mockResolvedValue({ kind: "voided", refund: { txHash, refundAmount: 10_000n, payment } })
      }
    });
    expect(proof).toEqual({ kind: "voided", refund: { refundAmount: 10_000n, txHash, payment } });
  });

  it("builds indexing first and enriches with settlement proof", () => {
    expect(buildCasinoRoundResult({ bet: baseBet })).toEqual({
      kind: "indexing",
      betId: 7n,
      requestId: 88n,
      randomHash: baseBet.randomHash,
      player: baseBet.player,
      stake: 10_000n,
      vrfFeeCharged: 90n,
      resolvedAt: 2,
      settlement: undefined
    });

    expect(
      buildCasinoRoundResult({
        bet: baseBet,
        settlement: {
          txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          payoutGross: 20_000n,
          payoutNet: 19_600n,
          refundAmount: 0n
        }
      })
    ).toMatchObject({
      kind: "settled",
      settlement: { payoutNet: 19_600n }
    });
  });

  it("falls back to direct GameHub terminal proof when the indexer has not caught up", async () => {
    const getTerminalProof = vi.fn().mockResolvedValue({
      kind: "settled",
      settlement: {
        txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        payoutGross: 20_000n,
        payoutNet: 19_600n,
        refundAmount: 0n,
        feeOnPayout: 400n,
        protocolFeeAccrual: 200n
      }
    });

    const proof = await resolveCasinoTerminalProof({
      terminalBet: baseBet,
      recentBets: [],
      db: undefined,
      gameHub: { getTerminalProof }
    });

    expect(getTerminalProof).toHaveBeenCalledWith(7n);
    expect(proof).toMatchObject({
      kind: "settled",
      settlement: {
        payoutNet: 19_600n,
        refundAmount: 0n
      }
    });
  });

  it("keeps waiting when a terminal proof is missing payout facts", async () => {
    await expect(
      resolveCasinoTerminalProof({
        terminalBet: baseBet,
        recentBets: [],
        db: undefined,
        gameHub: {
          getTerminalProof: vi.fn().mockResolvedValue({
            kind: "settled",
            settlement: {
              txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
            }
          })
        }
      })
    ).resolves.toBeNull();

    expect(
      buildCasinoRoundResult({
        bet: baseBet,
        settlement: {
          txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }
      })
    ).toMatchObject({ kind: "indexing" });
  });

  it("does not treat incomplete round results as final overlay data", () => {
    expect(
      isCasinoTerminalRoundResult(
        buildCasinoRoundResult({
          bet: baseBet,
          settlement: {
            txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
          }
        })
      )
    ).toBe(false);

    expect(
      isCasinoTerminalRoundResult(
        buildCasinoRoundResult({
          bet: baseBet,
          settlement: {
            txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            payoutNet: 19_600n,
            refundAmount: 0n
          }
        })
      )
    ).toBe(true);
  });

  it("keeps the result in reading state when direct GameHub proof read fails", async () => {
    const getTerminalProof = vi.fn().mockRejectedValue(new Error("range limit"));

    await expect(
      resolveCasinoTerminalProof({
        terminalBet: baseBet,
        recentBets: [],
        db: undefined,
        gameHub: { getTerminalProof }
      })
    ).resolves.toBeNull();
  });

  it("only opens the final result modal after terminal proof is available", async () => {
    vi.useFakeTimers();
    const proof = {
      kind: "settled" as const,
      settlement: {
        txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const,
        payoutGross: 20_000n,
        payoutNet: 19_600n,
        refundAmount: 0n
      }
    };
    const getTerminalProof = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(proof);
    const setIsPending = vi.fn();
    const setShowResult = vi.fn();
    const setResultProof = vi.fn();
    const reset = vi.fn();

    renderHook(() =>
      useGameResolutionEffect({
        terminalBet: baseBet,
        recentBets: [],
        db: undefined,
        gameHub: { getTerminalProof },
        setIsPending,
        setShowResult,
        setResultProof,
        reset
      })
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(setIsPending).toHaveBeenCalledWith(true);
    expect(setShowResult).not.toHaveBeenCalledWith(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
      await Promise.resolve();
    });

    expect(setShowResult).toHaveBeenCalledWith(true);
    expect(setResultProof).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "settled",
        settlement: expect.objectContaining({ payoutNet: 19_600n })
      })
    );
  });

  it("reads the proof while the table reveals, and shows it only once the table is done", async () => {
    const getTerminalProof = vi.fn().mockResolvedValue({
      kind: "settled" as const,
      settlement: {
        txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const,
        payoutGross: 20_000n,
        payoutNet: 19_600n,
        refundAmount: 0n
      }
    });
    const args = {
      terminalBet: baseBet,
      recentBets: [],
      db: undefined,
      gameHub: { getTerminalProof },
      setIsPending: vi.fn(),
      setShowResult: vi.fn(),
      setResultProof: vi.fn(),
      reset: vi.fn()
    };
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

  it("does not open the final result modal for incomplete terminal proof", async () => {
    vi.useFakeTimers();
    const getTerminalProof = vi.fn().mockResolvedValue({
      kind: "settled",
      settlement: {
        txHash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      }
    });
    const setIsPending = vi.fn();
    const setShowResult = vi.fn();
    const setResultProof = vi.fn();
    const reset = vi.fn();

    renderHook(() =>
      useGameResolutionEffect({
        terminalBet: baseBet,
        recentBets: [],
        db: undefined,
        gameHub: { getTerminalProof },
        setIsPending,
        setShowResult,
        setResultProof,
        reset
      })
    );

    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
      await Promise.resolve();
    });

    expect(setShowResult).not.toHaveBeenCalledWith(true);
    expect(setResultProof).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "settled" }));
  });
  it("keeps a payout-only terminal proof in indexing until the refund is proven", async () => {
    const settlement = { payoutNet: 196000n, txHash: "0xabc" as const };
    expect(buildCasinoRoundResult({ bet: baseBet, settlement }).kind).toBe("indexing");
    await expect(
      resolveCasinoTerminalProof({
        terminalBet: baseBet,
        recentBets: [],
        db: undefined,
        gameHub: { getTerminalProof: vi.fn().mockResolvedValue({ kind: "settled", settlement }) }
      })
    ).resolves.toBeNull();
  });
});

describe("payment evidence alongside indexed settlement", () => {
  const indexedTx = `0x${"ab".repeat(32)}` as const;
  function db() {
    return {
      gameHubEvents: {
        where: () => ({
          equals: () => ({
            toArray: async () => [
              {
                eventName: "BetFinalized",
                txHash: indexedTx,
                argsJson: JSON.stringify({
                  positionId: "7",
                  payoutNet: "19600",
                  refundAmount: "10000"
                })
              }
            ]
          })
        })
      }
    } as any;
  }
  const recentBets = [{ betId: "7", state: "finalized" as const, lastTxHash: indexedTx }];
  it("does not mistake complete indexed payout facts for proof of cash delivery", async () => {
    const payment = { status: "payable", amount: "29600" };
    const getTerminalProof = vi.fn().mockResolvedValue({
      kind: "settled",
      settlement: { txHash: indexedTx, payoutNet: 19600n, refundAmount: 10000n, payment }
    });
    const proof = await resolveCasinoTerminalProof({
      terminalBet: baseBet,
      recentBets,
      db: db(),
      gameHub: { getTerminalProof }
    });
    expect(getTerminalProof).toHaveBeenCalledWith(7n);
    expect(proof).toMatchObject({ kind: "settled", settlement: { txHash: indexedTx, payment } });
  });
  it("keeps indexed settlement available without claiming a transfer when RPC is unavailable", async () => {
    const getTerminalProof = vi.fn().mockRejectedValue(new Error("RPC unavailable"));
    const proof = await resolveCasinoTerminalProof({
      terminalBet: baseBet,
      recentBets,
      db: db(),
      gameHub: { getTerminalProof }
    });
    expect(proof).toMatchObject({
      kind: "settled",
      settlement: { payoutNet: 19600n, refundAmount: 10000n, txHash: indexedTx }
    });
    if (proof?.kind === "settled") expect(proof.settlement.payment).toBeUndefined();
  });
  it("does not attach replacement transaction payment evidence to the old indexed transaction", async () => {
    const replacement = {
      kind: "settled",
      settlement: {
        txHash: `0x${"cd".repeat(32)}`,
        payoutNet: 19600n,
        refundAmount: 10000n,
        payment: { status: "transferred", amount: "29600" }
      }
    };
    const proof = await resolveCasinoTerminalProof({
      terminalBet: baseBet,
      recentBets,
      db: db(),
      gameHub: { getTerminalProof: vi.fn().mockResolvedValue(replacement) }
    });
    expect(proof).toEqual(replacement);
  });
});
