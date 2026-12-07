import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";

import { useUnspoiledBalance } from "./use-unspoiled-balance";

function setup(balance: bigint) {
  return renderHook(
    (p: { balance: bigint; secret: bigint | null; scope: string }) =>
      useUnspoiledBalance(p.balance, p.secret, p.scope),
    { initialProps: { balance, secret: null as bigint | null, scope: "a" } }
  );
}

describe("useUnspoiledBalance", () => {
  it("shows the stake leaving but holds the payout back until the result is shown", () => {
    const { result, rerender } = setup(100n);
    rerender({ balance: 90n, secret: 7n, scope: "a" });
    expect(result.current).toBe(90n);
    rerender({ balance: 109n, secret: 7n, scope: "a" });
    expect(result.current).toBe(90n);
    rerender({ balance: 109n, secret: null, scope: "a" });
    expect(result.current).toBe(109n);
  });

  it("holds nothing back from another wallet or asset", () => {
    const { result, rerender } = setup(90n);
    rerender({ balance: 500n, secret: 7n, scope: "b" });
    expect(result.current).toBe(500n);
  });
});
