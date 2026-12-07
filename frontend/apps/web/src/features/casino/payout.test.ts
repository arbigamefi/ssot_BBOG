import { describe, expect, it } from "vitest";

import { sharePayout } from "./payout";

describe("sharePayout", () => {
  it("rounds the gross payout down, then the house edge on it, as the modules and GameHub do", () => {
    // Roulette, 12 numbers, 1.00 at a 2% edge: gross 3.083333, edge 0.061666, paid 3.021667.
    expect(sharePayout(1_000_000n, 37, 12, 200)).toBe(3_021_667n);
    expect(sharePayout(1_000_000n, 37, 0, 200)).toBe(0n);
    expect(sharePayout(1_000_000n, 100, 50, 200)).toBe(1_960_000n);
  });
});
