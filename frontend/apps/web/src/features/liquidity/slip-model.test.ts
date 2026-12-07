import { describe, expect, it } from "vitest";

import { depositBlock, parseDepositAmount, parseWithdrawalPercent } from "./slip-model";

const OPEN = {
  supported: true,
  readOnly: false,
  depositsEnabled: true,
  snapshotFailed: false,
  snapshot: { riskInPaused: false, lpStatus: "ready" as const },
  wrongNetwork: false,
  connected: true,
  assets: 10n,
  balance: 10n
};

describe("liquidity slip model", () => {
  it("uses the Vault's exact percentage units", () => {
    expect(parseWithdrawalPercent("100")).toBe(1_000_000_000_000n);
    expect(parseWithdrawalPercent("0.0000000001")).toBe(1n);
    for (const bad of ["0", "100.0000000001", "-1", "", "1e2", "0.00000000001"])
      expect(parseWithdrawalPercent(bad)).toBeUndefined();
  });

  it("reads an amount exactly, and tells a missing one from a wrong one", () => {
    expect(parseDepositAmount("1.25", 6)).toBe(1_250_000n);
    expect(parseDepositAmount("", 6)).toBeUndefined();
    for (const bad of ["0", "-1", "1.2.3", "1,5", "0.0000001"])
      expect(parseDepositAmount(bad, 6)).toBeNull();
  });

  it("names the first thing that stops a deposit, the pool's rules before the wallet", () => {
    expect(depositBlock(OPEN)).toBeUndefined();
    expect(depositBlock({ ...OPEN, assets: undefined })).toBeUndefined();
    expect(depositBlock({ ...OPEN, assets: 11n })).toEqual({ kind: "balance" });
    expect(depositBlock({ ...OPEN, assets: null })).toEqual({ kind: "amount" });
    expect(depositBlock({ ...OPEN, connected: false })).toEqual({ kind: "connect" });
    expect(depositBlock({ ...OPEN, connected: false, wrongNetwork: true })).toEqual({
      kind: "network"
    });
    const blocked = { ...OPEN, connected: false, wrongNetwork: true, assets: null };
    expect(
      depositBlock({ ...blocked, snapshot: { riskInPaused: false, lpStatus: "unbookedResult" } })
    ).toEqual({ kind: "status", status: "unbookedResult" });
    expect(
      depositBlock({ ...blocked, snapshot: { riskInPaused: true, lpStatus: "unbookedResult" } })
    ).toEqual({ kind: "paused" });
    expect(depositBlock({ ...blocked, snapshotFailed: true })).toEqual({ kind: "unavailable" });
    expect(depositBlock({ ...blocked, depositsEnabled: false, snapshotFailed: true })).toEqual({
      kind: "closed"
    });
  });
});
