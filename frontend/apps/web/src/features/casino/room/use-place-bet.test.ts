import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaceBetInput, PlaceBetPlan } from "@ssot/ssot";
import type { SSOTSDK } from "@ssot/ssot/sdk";

import { usePlaceBet } from "./use-place-bet";

const TX = `0x${"ab".repeat(32)}` as const;
const plan = { chainId: 84532, preview: { needsApproval: false } } as PlaceBetPlan;
const gameHub = {
  planPlaceBet: vi.fn(),
  executePlan: vi.fn(),
  reconcilePlaceBetTx: vi.fn()
};
const sdkOf = (account?: string) => ({ account, gameHub }) as unknown as SSOTSDK;
const sdk = sdkOf("0x5Ea1000000000000000000000000000000007C04");
const bet = (stake: bigint) => ({ stake, maxHouseEdgeBps: 200 }) as PlaceBetInput;

function setup(props: Partial<Parameters<typeof usePlaceBet>[0]> = {}) {
  return renderHook(usePlaceBet, { initialProps: { sdk, input: bet(1n), ...props } });
}

const place = (result: ReturnType<typeof setup>["result"]) => act(() => result.current.placeBet());

/** A promise and the function that keeps it. */
function pending<T>() {
  let keep!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (keep = resolve));
  return { promise, keep };
}

describe("usePlaceBet", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    gameHub.planPlaceBet.mockResolvedValue(plan);
    gameHub.executePlan.mockResolvedValue({ placeBetTx: { ok: true, txHash: TX }, betId: 12n });
  });
  afterEach(cleanup);

  it("checks the bet on the slip, then signs it", async () => {
    const { result } = setup();
    await place(result);
    expect(gameHub.planPlaceBet.mock.calls).toEqual([[bet(1n)]]);
    expect(gameHub.executePlan.mock.calls).toEqual([[plan, expect.any(Function)]]);
    expect(result.current.placing).toMatchObject({ status: "placed", betId: 12n });
  });

  it.each([
    ["no wallet", { sdk: sdkOf(undefined) }],
    ["no bet to place", { input: null }]
  ])("does nothing with %s", async (_, props) => {
    const { result } = setup(props);
    await place(result);
    expect(gameHub.planPlaceBet).not.toHaveBeenCalled();
    expect(result.current.placing.status).toBe("idle");
  });

  it("takes two immediate clicks for one", async () => {
    const { result } = setup();
    await act(async () => {
      await Promise.all([result.current.placeBet(), result.current.placeBet()]);
    });
    expect(gameHub.planPlaceBet).toHaveBeenCalledOnce();
  });

  it("checks afresh after a failure", async () => {
    gameHub.planPlaceBet.mockRejectedValueOnce(new Error("offline"));
    const { result, rerender } = setup();
    await place(result);
    expect(result.current.placing.status).toBe("failed");
    expect(gameHub.executePlan).not.toHaveBeenCalled();
    rerender({ sdk, input: bet(2n) });
    await place(result);
    expect(gameHub.planPlaceBet).toHaveBeenLastCalledWith(bet(2n));
    expect(result.current.placing.status).toBe("placed");
  });

  it.each([
    ["the stake", { sdk, input: bet(2n) }],
    ["the house edge", { sdk, input: { ...bet(1n), maxHouseEdgeBps: 300 } }],
    ["the wallet", { sdk: sdkOf("0x0000000000000000000000000000000000000002"), input: bet(1n) }]
  ])("drops the bet when %s changes while it is checked", async (_, next) => {
    const checked = pending<PlaceBetPlan>();
    gameHub.planPlaceBet.mockReturnValueOnce(checked.promise);
    const { result, rerender } = setup();
    let placed!: Promise<void>;
    act(() => {
      placed = result.current.placeBet();
    });
    rerender(next);
    await act(async () => {
      checked.keep(plan);
      await placed;
    });
    expect(gameHub.executePlan).not.toHaveBeenCalled();
    expect(result.current.placing).toMatchObject({
      status: "failed",
      error: { code: "BET_CONTEXT_CHANGED" }
    });
  });

  it("asks for no signature once the player has left the room", async () => {
    const checked = pending<PlaceBetPlan>();
    gameHub.planPlaceBet.mockReturnValueOnce(checked.promise);
    const { result, unmount } = setup();
    let placed!: Promise<void>;
    act(() => {
      placed = result.current.placeBet();
    });
    unmount();
    checked.keep(plan);
    await placed;
    expect(gameHub.executePlan).not.toHaveBeenCalled();
  });

  it("stops before the second signature when the bet changed after the first", async () => {
    const approved = pending<void>();
    gameHub.executePlan.mockImplementation(async (_plan, onStage) => {
      onStage("approve");
      await approved.promise;
      onStage("placeBet");
    });
    const { result, rerender } = setup();
    let placed!: Promise<void>;
    await act(async () => {
      placed = result.current.placeBet();
    });
    expect(result.current.placing).toMatchObject({ status: "signing", stage: "approve" });
    rerender({ sdk, input: bet(2n) });
    await act(async () => {
      approved.keep();
      await placed;
    });
    expect(result.current.placing).toMatchObject({
      status: "failed",
      error: { code: "BET_CONTEXT_CHANGED" }
    });
  });

  it("never turns a transaction that may have gone through into a second bet", async () => {
    gameHub.executePlan.mockRejectedValue(new Error("the connection dropped"));
    const { result } = setup();
    await place(result);
    expect(result.current.placing).toMatchObject({
      status: "failed",
      error: { code: "TX_STATUS_UNKNOWN" }
    });
    await place(result);
    expect(gameHub.planPlaceBet).toHaveBeenCalledOnce();
  });

  it("finds the bet of a transaction that timed out", async () => {
    gameHub.executePlan.mockResolvedValue({
      placeBetTx: {
        ok: false,
        txHash: TX,
        error: { code: "TX_TIMEOUT", message: "", severity: "warning", details: { chainId: 84532 } }
      }
    });
    gameHub.reconcilePlaceBetTx
      .mockRejectedValueOnce(new Error("still offline"))
      .mockResolvedValueOnce({ ok: true, betId: 42n });
    const { result } = setup();
    await place(result);
    await act(() => result.current.lookUp());
    expect(result.current.placing.error).toMatchObject({
      code: "TX_STATUS_UNKNOWN",
      details: { chainId: 84532, txHash: TX }
    });
    await act(() => result.current.lookUp());
    expect(result.current.placing).toMatchObject({ status: "placed", betId: 42n });
    expect(gameHub.executePlan).toHaveBeenCalledOnce();
    expect(gameHub.reconcilePlaceBetTx).toHaveBeenCalledWith(TX);
  });
});
