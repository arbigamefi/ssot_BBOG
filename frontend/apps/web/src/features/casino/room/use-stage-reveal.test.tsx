import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PAYING_MS, STILL_MS, useStageReveal } from "./use-stage-reveal";

describe("useStageReveal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // Without matchMedia, as in these tests, motion counts as reduced and the beats are skipped.
  const withMotion = () => vi.stubGlobal("matchMedia", () => ({ matches: false }));

  it("lies still for a beat, then a loss prints", () => {
    withMotion();
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(7n, "dice", 1, false));
    act(() => result.current.completeStageReveal());
    expect(result.current.stageReveal).toEqual({ betId: 7n, phase: "still" });
    act(() => {
      vi.advanceTimersByTime(STILL_MS);
    });
    expect(result.current.stageReveal).toEqual({ betId: 7n, phase: "revealed" });
  });

  it("pays a net win after the same beat, before it prints", () => {
    withMotion();
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(7n, "dice", 1, true));
    act(() => result.current.completeStageReveal());
    // A second callback changes nothing.
    act(() => result.current.completeStageReveal());
    expect(result.current.stageReveal?.phase).toBe("still");
    act(() => {
      vi.advanceTimersByTime(STILL_MS);
    });
    expect(result.current.stageReveal?.phase).toBe("paying");
    act(() => {
      vi.advanceTimersByTime(PAYING_MS);
    });
    expect(result.current.stageReveal?.phase).toBe("revealed");
  });

  it("reveals after the game's animation time when no callback arrives", () => {
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(7n, "sic-bo"));
    expect(result.current.stageReveal).toEqual({ betId: 7n, phase: "revealing" });
    act(() => {
      vi.advanceTimersByTime(3_699);
    });
    expect(result.current.stageReveal?.phase).toBe("revealing");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.stageReveal).toEqual({ betId: 7n, phase: "revealed" });
  });

  it.each([
    ["dice", 3, 10_500],
    ["roulette", 2, 12_500],
    ["slots", 3, 15_600],
    ["keno", 2, 10_500],
    ["plinko", 5, 9_500],
    ["coin-toss", 3, 7_200],
    ["baccarat", 3, 15_100],
    ["sic-bo", 3, 8_600]
  ])("gives %s time for the deadlines of %i rounds", (slug, rounds, ms) => {
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(6n, slug, rounds));
    act(() => {
      vi.advanceTimersByTime(ms - 1);
    });
    expect(result.current.stageReveal?.phase).toBe("revealing");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.stageReveal?.phase).toBe("revealed");
  });

  it("lets the animation's callback finish the reveal early", () => {
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(8n, "baccarat"));
    act(() => result.current.completeStageReveal());
    expect(result.current.stageReveal).toEqual({ betId: 8n, phase: "revealed" });
  });

  it("reveals at once for a game without an animation time", () => {
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(9n, "unknown-game"));
    expect(result.current.stageReveal).toEqual({ betId: 9n, phase: "revealed" });
  });

  it("clears the reveal and its timer, so a stale timer cannot bring it back", () => {
    const { result } = renderHook(() => useStageReveal());
    act(() => result.current.startStageReveal(10n, "roulette"));
    act(() => result.current.clearStageReveal());
    expect(result.current.stageReveal).toBeNull();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(result.current.stageReveal).toBeNull();
  });
});
