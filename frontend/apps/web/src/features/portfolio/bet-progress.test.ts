import { describe, expect, it } from "vitest";
import type { GameHubEventRow } from "@ssot/ssot/indexer";

import { betResult, betSteps, matchesBetId } from "./bet-progress";

function event(eventName: string, args: Record<string, unknown> = {}, txHash = "0xaaa") {
  return {
    eventName,
    txHash,
    argsJson: JSON.stringify({ positionId: "42", ...args })
  } as unknown as GameHubEventRow;
}

describe("matchesBetId", () => {
  it("compares the bet's id as a number and survives a broken row", () => {
    expect(matchesBetId(event("BetPlaced"), "42")).toBe(true);
    expect(matchesBetId(event("BetPlaced", { positionId: 42 }), "42")).toBe(true);
    expect(matchesBetId(event("BetPlaced"), "4")).toBe(false);
    expect(matchesBetId({ ...event("BetPlaced"), argsJson: "{" }, "42")).toBe(false);
  });
});

describe("betSteps", () => {
  it("marks only what has happened, with the times and transactions known", () => {
    expect(betSteps("randomReady", { placedAt: 10 } as any, [event("BetPlaced")])).toEqual([
      { key: "placed", done: true, at: 10, txHash: "0xaaa" },
      { key: "randomReady", done: true },
      { key: "finalized", done: false }
    ]);
  });

  it("gives a refund no random number, and a void one it could not settle", () => {
    expect(betSteps("refunded", null, []).map((step) => step.key)).toEqual(["placed", "refunded"]);
    expect(betSteps("voided", null, []).map((step) => step.key)).toEqual([
      "placed",
      "randomReady",
      "voided"
    ]);
  });
});

describe("betResult", () => {
  const bet = { stake: 1_000_000n };

  it("adds the unused stake to the award", () => {
    expect(
      betResult("finalized", bet, null, [
        event("BetFinalized", { payoutNet: "500000", refundAmount: "400000" })
      ])
    ).toEqual({ returned: 900_000n, net: -100_000n });
  });

  it("returns the whole stake of a void", () => {
    expect(betResult("voided", bet, null, [])).toEqual({ returned: 1_000_000n, net: 0n });
  });

  it("says nothing while the bet is open or an amount is missing", () => {
    expect(betResult("placed", bet, null, [])).toBeFalsy();
    expect(betResult("finalized", bet, null, [])).toBeFalsy();
  });
});
