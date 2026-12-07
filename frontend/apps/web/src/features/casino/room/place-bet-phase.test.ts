import { describe, expect, it } from "vitest";

import { derivePlaceBetButtonPhase } from "./place-bet-phase";

const settled = {
  roundPhase: "ready" as const,
  activeBetState: "finalized",
  activeBetId: 7n
};

describe("derivePlaceBetButtonPhase", () => {
  it("reveals a bet whose number is in until the room has shown it", () => {
    expect(derivePlaceBetButtonPhase(settled)).toBe("revealing");
    expect(derivePlaceBetButtonPhase({ ...settled, activeBetState: "randomReady" })).toBe(
      "revealing"
    );
    expect(derivePlaceBetButtonPhase({ ...settled, revealedBetId: 6n })).toBe("revealing");
    expect(derivePlaceBetButtonPhase({ ...settled, revealedBetId: 7n })).toBe("ready");
  });

  it("follows the round for a bet with no number to show", () => {
    expect(derivePlaceBetButtonPhase({ ...settled, activeBetState: "placed" })).toBe("ready");
    expect(derivePlaceBetButtonPhase({ ...settled, activeBetState: "refunded" })).toBe("ready");
    expect(derivePlaceBetButtonPhase({ roundPhase: "ready" })).toBe("ready");
  });
});
