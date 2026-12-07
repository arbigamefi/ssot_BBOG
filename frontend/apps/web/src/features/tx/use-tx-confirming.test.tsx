import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TxJournalEntry } from "@ssot/ssot/sdk";

vi.mock("../../ssot/release/release-provider", () => ({ useRelease: () => ({ chainId: 84532 }) }));

import { recordTx } from "./journal";
import { useTxConfirming } from "./use-tx-confirming";

let sent = 0;
function entry(overrides: Partial<TxJournalEntry> = {}): TxJournalEntry {
  return {
    chainId: 84532,
    releaseDigest: "0x1",
    txHash: `0x${++sent}`,
    action: "DEPOSIT",
    status: "submitted",
    ok: false,
    createdAt: 1_000,
    ...overrides
  };
}

/** Each test starts after the previous one's entries. */
function confirming(startedAt: number | undefined) {
  return renderHook(() => useTxConfirming(["APPROVE_DEPOSIT", "DEPOSIT"], startedAt)).result;
}

describe("useTxConfirming", () => {
  afterEach(cleanup);

  it("is true from the send of the flow's transaction until its block", () => {
    const result = confirming(1_000);
    const deposit = entry();
    expect(result.current).toBe(false);
    act(() => recordTx(entry({ action: "APPROVE_DEPOSIT", status: "mined" })));
    expect(result.current).toBe(false);
    act(() => recordTx(deposit));
    expect(result.current).toBe(true);
    act(() => recordTx({ ...deposit, status: "mined", ok: true }));
    expect(result.current).toBe(false);
  });

  it.each([
    ["an earlier attempt", entry({ createdAt: 1_999 })],
    ["another action", entry({ action: "WITHDRAW", createdAt: 2_000 })],
    ["another chain", entry({ chainId: 8453, createdAt: 2_000 })],
    ["a transaction already in a block", entry({ status: "mined", createdAt: 2_000 })]
  ])("ignores %s", (_name, item) => {
    const result = confirming(2_000);
    act(() => recordTx(item));
    expect(result.current).toBe(false);
  });

  it("is false when nothing is being sent", () => {
    act(() => recordTx(entry({ createdAt: 3_000 })));
    expect(confirming(undefined).current).toBe(false);
  });
});
