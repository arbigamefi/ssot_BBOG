import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SSOTSDK } from "@ssot/ssot/sdk";

import { formatFee, useGameTerms, vrfFeeBudget } from "./use-game-terms";

const gameId = "0x11" as const;
const config = {
  gameId,
  module: "0x2222222222222222222222222222222222222222",
  maxBetCount: 25,
  houseEdgeBps: 200,
  callbackGasLimit: 2447746
};
function setup() {
  const getGameConfig = vi.fn().mockResolvedValue(config);
  const quoteVRFFee = vi.fn().mockResolvedValue(123n);
  return {
    getGameConfig,
    quoteVRFFee,
    sdk: { gameHub: { getGameConfig, quoteVRFFee } } as unknown as SSOTSDK
  };
}
afterEach(cleanup);
describe("useGameTerms", () => {
  it("reads admission and quotes the selected game and count", async () => {
    const { sdk, getGameConfig, quoteVRFFee } = setup();
    const { result } = renderHook(() => useGameTerms({ sdk, gameId, rounds: 20 }));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.quote).toBe(123n));
    expect(result.current.status).toBe("ready");
    expect(getGameConfig).toHaveBeenCalledWith(gameId);
    expect(quoteVRFFee).toHaveBeenCalledWith(gameId, 20);
    expect(result.current.config?.maxBetCount).toBe(25);
  });
  it("retains the actual smaller limit but never quotes an excess round count", async () => {
    const { sdk, quoteVRFFee } = setup();
    const { result } = renderHook(() => useGameTerms({ sdk, gameId, rounds: 26 }));
    await waitFor(() => expect(result.current.status).toBe("invalidCount"));
    expect(result.current.config?.maxBetCount).toBe(25);
    expect(quoteVRFFee).not.toHaveBeenCalled();
  });
  it("drops a stale quote immediately when the game changes and ignores a late response", async () => {
    const { sdk, getGameConfig, quoteVRFFee } = setup();
    let finish!: (value: bigint) => void;
    quoteVRFFee
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValue(456n);
    const { result, rerender } = renderHook(
      ({ id }) => useGameTerms({ sdk, gameId: id, rounds: 1 }),
      { initialProps: { id: gameId as `0x${string}` } }
    );
    await waitFor(() => expect(quoteVRFFee).toHaveBeenCalledTimes(1));
    getGameConfig.mockResolvedValue({ ...config, gameId: "0x22" });
    rerender({ id: "0x22" });
    expect(result.current.quote).toBeUndefined();
    await waitFor(() => expect(result.current.quote).toBe(456n));
    await act(async () => finish(123n));
    expect(result.current.quote).toBe(456n);
  });
  it("refreshes the fee and game admission together after a governance change", async () => {
    const { sdk, getGameConfig } = setup();
    const { result } = renderHook(() => useGameTerms({ sdk, gameId, rounds: 1 }));
    await waitFor(() => expect(result.current.config?.houseEdgeBps).toBe(200));
    getGameConfig.mockResolvedValue({ ...config, houseEdgeBps: 300 });
    act(() => result.current.refresh());
    expect(result.current.config).toBeUndefined();
    await waitFor(() => expect(result.current.config?.houseEdgeBps).toBe(300));
  });
  it("clears admission after a failed refresh instead of retaining an apparently healthy quote", async () => {
    const { sdk, getGameConfig } = setup();
    const { result } = renderHook(() => useGameTerms({ sdk, gameId, rounds: 1 }));
    await waitFor(() => expect(result.current.quote).toBe(123n));
    getGameConfig.mockRejectedValue(new Error("RPC"));
    act(() => result.current.refresh());
    expect(result.current.quote).toBeUndefined();
    await waitFor(() => expect(result.current.status).toBe("gameUnavailable"));
    expect(result.current.config).toBeUndefined();
  });
  it("never quotes a disabled game and reports it closed (ADR-0037 §6)", async () => {
    const { sdk, getGameConfig, quoteVRFFee } = setup();
    getGameConfig.mockResolvedValue({ ...config, disabled: true });
    const { result } = renderHook(() => useGameTerms({ sdk, gameId, rounds: 1 }));
    await waitFor(() => expect(result.current.config?.disabled).toBe(true));
    expect(quoteVRFFee).not.toHaveBeenCalled();
    expect(result.current.quote).toBeUndefined();
  });
});

describe("the randomness fee", () => {
  it("is the quote and half as much again, as the wallet sends it", () => {
    expect(vrfFeeBudget(37_220_000_000_000n)).toBe(55_830_000_000_000n);
    expect(vrfFeeBudget(undefined)).toBeUndefined();
  });

  it("prints two figures, rounded up", () => {
    expect(formatFee(73_169_600_001_705n)).toBe("0.000074 ETH");
    expect(formatFee(73_000_000_000_000n)).toBe("0.000073 ETH");
    expect(formatFee(99_100_000_000_000n)).toBe("0.0001 ETH");
    expect(formatFee(1_240_000_000_000_000_000n)).toBe("1.3 ETH");
    expect(formatFee(0n)).toBe("0 ETH");
    expect(formatFee(undefined)).toBe("—");
  });
});
