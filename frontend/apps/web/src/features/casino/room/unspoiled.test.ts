import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";

import type { GameWalletBalance } from "./hooks";
import { useUnspoiledBalance } from "./unspoiled";

const usdc = (raw: bigint) => ({ raw }) as GameWalletBalance;

function setup(raw: bigint) {
  return renderHook(
    (p: { raw: bigint; secret: bigint | null; scope: string }) =>
      useUnspoiledBalance(usdc(p.raw), p.secret, p.scope),
    { initialProps: { raw, secret: null as bigint | null, scope: "a" } }
  );
}

describe("useUnspoiledBalance", () => {
  it("shows the stake leaving but holds the payout back until the result is shown", () => {
    const { result, rerender } = setup(100n);
    rerender({ raw: 90n, secret: 7n, scope: "a" });
    expect(result.current?.raw).toBe(90n);
    rerender({ raw: 109n, secret: 7n, scope: "a" });
    expect(result.current?.raw).toBe(90n);
    rerender({ raw: 109n, secret: null, scope: "a" });
    expect(result.current?.raw).toBe(109n);
  });

  it("holds nothing back from another wallet or asset", () => {
    const { result, rerender } = setup(90n);
    rerender({ raw: 500n, secret: 7n, scope: "b" });
    expect(result.current?.raw).toBe(500n);
  });
});
