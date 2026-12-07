import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainBet } from "@ssot/ssot";

const readCasinoOutcome = vi.hoisted(() => vi.fn());
vi.mock("./outcome", () => ({ readCasinoOutcome }));

import { revealTimeout } from "./game";
import { PAYING_MS, STILL_MS, useReveal } from "./use-reveal";

const REVEAL_MS = { first: 3_700, between: 1_700, last: 3_200 };
const loss = { kind: "sic-bo", netResult: -10n, playerOwed: 0n };
const win = { kind: "sic-bo", netResult: 10n, playerOwed: 20n };
const betOf = (state: DomainBet["state"], betId = 7n) =>
  ({ betId, state, betCount: 1 }) as DomainBet;

function setup(bet: DomainBet | undefined) {
  return renderHook(
    (props: { bet: DomainBet | undefined; gameHub: object }) =>
      useReveal({
        bet: props.bet,
        slug: "sic-bo",
        revealMs: REVEAL_MS,
        gameHub: props.gameHub as never
      }),
    { initialProps: { bet, gameHub: {} } }
  );
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("useReveal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    readCasinoOutcome.mockReset().mockResolvedValue(loss);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the number", async () => {
    const { result } = setup(betOf("placed"));
    await pass(0);
    expect(readCasinoOutcome).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ outcome: null, stage: undefined, revealed: false });
  });

  it("lies still for a beat once the table has shown a loss, then prints", async () => {
    const { result } = setup(betOf("finalized"));
    await pass(0);
    expect(result.current).toMatchObject({ outcome: loss, stage: "revealing" });
    act(() => result.current.finish());
    expect(result.current.stage).toBe("still");
    await pass(STILL_MS);
    expect(result.current).toMatchObject({ stage: "revealed", revealed: true });
  });

  it("pays a net win after the same beat, before it prints", async () => {
    readCasinoOutcome.mockResolvedValue(win);
    const { result } = setup(betOf("randomReady"));
    await pass(0);
    act(() => result.current.finish());
    act(() => result.current.finish());
    await pass(STILL_MS);
    expect(result.current.stage).toBe("paying");
    await pass(PAYING_MS);
    expect(result.current.stage).toBe("revealed");
  });

  it("stops waiting for a table that never says it is done", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { result } = setup(betOf("finalized"));
    await pass(0);
    await pass(3_699);
    expect(result.current.stage).toBe("revealing");
    await pass(1);
    expect(result.current.stage).toBe("revealed");
  });

  it("reads the number once, whatever else changes", async () => {
    const { result, rerender } = setup(betOf("randomReady"));
    await pass(0);
    const { outcome } = result.current;
    rerender({ bet: betOf("finalized"), gameHub: {} });
    await pass(0);
    expect(readCasinoOutcome).toHaveBeenCalledOnce();
    expect(result.current.outcome).toBe(outcome);
  });

  it("prints without the table when the number cannot be read", async () => {
    readCasinoOutcome.mockResolvedValue(null);
    const { result } = setup(betOf("finalized"));
    await pass(4 * 1_500);
    expect(readCasinoOutcome).toHaveBeenCalledTimes(5);
    expect(result.current).toMatchObject({ outcome: null, revealed: true });
  });

  it.each(["refunded", "voided"] as const)("has nothing to show of a %s bet", (state) => {
    const { result } = setup(betOf(state));
    expect(result.current).toMatchObject({ outcome: null, revealed: true });
    expect(readCasinoOutcome).not.toHaveBeenCalled();
  });

  it("forgets the bet once it leaves the table, timers and all", async () => {
    const { result, rerender } = setup(betOf("finalized"));
    await pass(0);
    rerender({ bet: undefined, gameHub: {} });
    expect(result.current).toMatchObject({ outcome: null, stage: undefined, revealed: false });
    await pass(10_000);
    expect(result.current.revealed).toBe(false);
    rerender({ bet: betOf("finalized", 8n), gameHub: {} });
    await pass(0);
    expect(result.current.stage).toBe("revealing");
  });
});

describe("revealTimeout", () => {
  it.each([
    [1, 3_700],
    [2, 6_900],
    [3, 8_600]
  ])("gives %i rounds %i ms", (rounds, ms) => {
    expect(revealTimeout(REVEAL_MS, rounds)).toBe(ms);
  });
});
