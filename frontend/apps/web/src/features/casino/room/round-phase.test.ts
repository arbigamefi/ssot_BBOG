import { describe, expect, it } from "vitest";

import { betPhase } from "./round-phase";

const placed = { state: "placed", placedAt: 1, refundDeadline: 3_601 } as const;
const ready = { ...placed, state: "randomReady" } as const;
const seconds = (n: number) => n * 1_000;

describe("betPhase", () => {
  it("waits for the number, and says when it is slow", () => {
    expect(betPhase(placed, {}, seconds(10))).toBe("waiting");
    expect(betPhase(placed, {}, seconds(62))).toBe("slow");
  });

  it("offers the refund past the deadline, and only once no number is known to have come", () => {
    expect(betPhase(placed, {}, seconds(3_602))).toBe("slow");
    expect(betPhase(placed, { unbookedNumber: false }, seconds(3_602))).toBe("refundable");
    expect(betPhase(placed, { unbookedNumber: false }, seconds(3_600))).toBe("slow");
  });

  it("leaves a number that cannot be booked to a later settlement or void", () => {
    expect(betPhase(placed, { unbookedNumber: true }, seconds(62))).toBe("unbooked");
    expect(betPhase(placed, { unbookedNumber: true }, seconds(3_602))).toBe("unbooked");
    expect(betPhase(ready, { settlementReverted: true }, seconds(62))).toBe("unbooked");
  });

  it("offers the settlement once the keeper is late with it", () => {
    expect(betPhase(ready, {}, seconds(20))).toBe("settling");
    expect(betPhase(ready, { randomReadyAt: seconds(1) }, seconds(20))).toBe("settling");
    expect(betPhase(ready, { randomReadyAt: seconds(1) }, seconds(31))).toBe("settleOffered");
    // A bet with its number is never refunded.
    expect(
      betPhase(ready, { randomReadyAt: seconds(1), unbookedNumber: false }, seconds(3_602))
    ).toBe("settleOffered");
  });

  it.each(["finalized", "refunded", "voided"] as const)("is done once %s", (state) => {
    expect(betPhase({ ...placed, state }, {}, seconds(10))).toBe("done");
  });
});
