import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SSOTSDK } from "@ssot/ssot/sdk";

vi.mock("../../../app-shell/rpc", () => ({ resolvePublicWsRpcUrl: () => undefined }));

import { useRoundWatcher } from "./use-round-watcher";

const NOW = 1_800_000_000;
const placed = { betId: 7n, state: "placed", placedAt: NOW - 1, refundDeadline: NOW + 3_600 };
/** Two hours old, past its refund deadline. */
const overdue = { ...placed, placedAt: NOW - 7_200, refundDeadline: NOW - 60 };
const ready = { ...overdue, state: "randomReady" };

const ok = async () => ({ ok: true });
const fails = (code: string) => async () => ({ ok: false, error: { code } });

function watch(gameHub: Record<string, () => Promise<unknown>>) {
  const hub = {
    getBet: vi.fn(async () => overdue as unknown),
    getVoidStatus: vi.fn(async () => ({ resultReceived: false }) as unknown),
    refund: vi.fn(ok as () => Promise<unknown>),
    finalize: vi.fn(ok as () => Promise<unknown>)
  };
  for (const [name, read] of Object.entries(gameHub))
    hub[name as keyof typeof hub].mockImplementation(read);
  const sdk = { release: { chainId: 84532 }, gameHub: hub } as unknown as SSOTSDK;
  const onTerminal = vi.fn();
  const hook = renderHook(
    ({ betId }: { betId?: bigint }) => useRoundWatcher({ sdk, betId, onTerminal }),
    { initialProps: { betId: 7n as bigint | undefined } }
  );
  return { ...hook, hub, onTerminal };
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("useRoundWatcher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1_000);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("follows a bet until it ends, then stops reading", async () => {
    const states = [placed, placed, { ...placed, state: "finalized" }];
    const { result, hub, onTerminal, rerender } = watch({
      getBet: async () => states[Math.min(hub.getBet.mock.calls.length, states.length) - 1]
    });
    expect(result.current.phase).toBe("waiting");
    await pass(2_000);
    expect(result.current.phase).toBe("waiting");
    expect(onTerminal).not.toHaveBeenCalled();
    await pass(2_000);
    expect(result.current.phase).toBe("done");
    expect(onTerminal.mock.calls).toEqual([[states[2]]]);
    await pass(10_000);
    expect(hub.getBet).toHaveBeenCalledTimes(3);

    rerender({ betId: undefined });
    expect(result.current).toMatchObject({ phase: "idle", bet: undefined });
  });

  it("gives a node that is behind some time to find the bet", async () => {
    const { result } = watch({
      getBet: async () => {
        throw new Error('The contract function "getBet" reverted. Error: BetNotFound(uint256) (7)');
      }
    });
    await pass(14_000);
    expect(result.current.phase).toBe("waiting");
    await pass(4_000);
    expect(result.current.phase).toBe("failed");
  });

  it("keeps the bet it has when a later read fails", async () => {
    const { result, hub } = watch({ getBet: async () => placed });
    await pass(0);
    hub.getBet.mockRejectedValue(new Error("offline"));
    await pass(4_000);
    expect(result.current).toMatchObject({ phase: "waiting", bet: placed });
  });

  it("says when a bet cannot be read at all", async () => {
    const { result } = watch({
      getBet: async () => {
        throw new Error("offline");
      }
    });
    await pass(0);
    expect(result.current.phase).toBe("failed");
  });

  it("never offers the refund for a number that came but is not booked", async () => {
    const { result, hub } = watch({ getVoidStatus: async () => ({ resultReceived: true }) });
    await pass(0);
    expect(result.current.phase).toBe("unbooked");
    expect(result.current.refund).toBeUndefined();
    expect(hub.getVoidStatus).toHaveBeenCalledWith(7n);
  });

  it("offers the refund once GameHub is known to hold no number", async () => {
    const { result, hub } = watch({});
    await pass(0);
    expect(result.current.phase).toBe("refundable");
    await act(() => result.current.refund!());
    expect(hub.refund).toHaveBeenCalledWith(7n);
    expect(result.current.phase).toBe("refundable");
  });

  it("keeps the refund hidden while that cannot be read", async () => {
    const { result } = watch({
      getVoidStatus: async () => {
        throw new Error("offline");
      }
    });
    await pass(0);
    expect(result.current.phase).toBe("slow");
    expect(result.current.refund).toBeUndefined();
  });

  it("drops the refund when it finds the number has come", async () => {
    const { result } = watch({ refund: fails("REVERT_InvalidRandomReceipt") });
    await pass(0);
    await act(() => result.current.refund!());
    expect(result.current.phase).toBe("unbooked");
    await pass(4_000);
    expect(result.current.phase).toBe("unbooked");
  });

  it("drops the settlement the contract refuses, for good", async () => {
    const { result, hub } = watch({
      getBet: async () => ready,
      finalize: fails("REVERT_SettlementFailed")
    });
    await pass(30_000);
    expect(result.current.phase).toBe("settleOffered");
    await act(() => result.current.settle!());
    expect(hub.finalize).toHaveBeenCalledWith(7n);
    expect(result.current.phase).toBe("unbooked");
    await pass(4_000);
    expect(result.current.phase).toBe("unbooked");
  });

  it("offers the settlement again after the wallet cancels it", async () => {
    const { result } = watch({ getBet: async () => ready, finalize: fails("USER_REJECTED") });
    await pass(30_000);
    await act(() => result.current.settle!());
    expect(result.current.phase).toBe("settleOffered");
    expect(result.current.settle).toBeDefined();
  });
});
