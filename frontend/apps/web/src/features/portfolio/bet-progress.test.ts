import { describe, expect, it } from "vitest";

import { betResult, betSteps } from "./bet-progress";

describe("betSteps", () => {
  it("marks only what has happened, with the times and transaction known", () => {
    expect(betSteps({ state: "randomReady", placedAt: 10 })).toEqual([
      { key: "placed", done: true, at: 10 },
      { key: "randomReady", done: true },
      { key: "finalized", done: false }
    ]);
    expect(
      betSteps(
        { state: "finalized", placedAt: 10, resolvedAt: 20 },
        { kind: "settled", settlement: { txHash: "0xaaa" } }
      ).at(-1)
    ).toEqual({ key: "finalized", done: true, at: 20, txHash: "0xaaa" });
  });

  it("gives a refund no random number, and a void one it could not settle", () => {
    const keys = (state: "refunded" | "voided") =>
      betSteps({ state, placedAt: 10 }).map((step) => step.key);
    expect(keys("refunded")).toEqual(["placed", "refunded"]);
    expect(keys("voided")).toEqual(["placed", "randomReady", "voided"]);
  });
});

describe("betResult", () => {
  const stake = 1_000_000n;

  it("adds the unused stake to the award", () => {
    expect(
      betResult(
        { state: "finalized", stake },
        { kind: "settled", settlement: { payoutNet: 500_000n, refundAmount: 400_000n } }
      )
    ).toEqual({ returned: 900_000n, net: -100_000n });
  });

  it("returns the stake of a refund once proven, and of a void at once", () => {
    const returned = { returned: stake, net: 0n };
    expect(betResult({ state: "refunded", stake })).toBeUndefined();
    expect(
      betResult({ state: "refunded", stake }, { kind: "refunded", refund: { refundAmount: stake } })
    ).toEqual(returned);
    expect(betResult({ state: "voided", stake })).toEqual(returned);
  });

  it("says nothing while the bet is open or an amount is missing", () => {
    expect(betResult({ state: "placed", stake })).toBeUndefined();
    expect(betResult({ state: "finalized", stake })).toBeUndefined();
    expect(
      betResult({ state: "finalized", stake }, { kind: "settled", settlement: { payoutNet: 1n } })
    ).toBeUndefined();
  });
});
