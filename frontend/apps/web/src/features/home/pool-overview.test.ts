import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPoolOverview } from "./pool-overview";

const valid = { source: "rpc", chainId: 8453, releaseDigest: "release-a", rows: [] };
afterEach(() => vi.unstubAllGlobals());
function respond(body: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}
describe("fetchPoolOverview", () => {
  it.each([
    [valid, 429],
    [{ ...valid, source: "unavailable" }, 200],
    [{ ...valid, chainId: 84532 }, 200],
    [{ ...valid, releaseDigest: "old-release" }, 200],
    [{ ...valid, rows: null }, 200]
  ])(
    "rejects failed or mismatched reads rather than returning empty balances",
    async (body, status) => {
      respond(body, status);
      await expect(fetchPoolOverview(8453, "release-a")).rejects.toThrow();
    }
  );
  it("accepts a successful empty response and preserves exact asset units", async () => {
    respond(valid);
    await expect(fetchPoolOverview(8453, "release-a")).resolves.toEqual([]);
    respond({
      ...valid,
      rows: [
        {
          address: "0x01",
          symbol: "WETH",
          decimals: 18,
          lpCapital: "1234567890123456789",
          lockedCapital: "0",
          turnover: "0"
        }
      ]
    });
    const [pool] = await fetchPoolOverview(8453, "release-a");
    expect(pool?.lpCapital).toBe(1234567890123456789n);
    expect(pool?.decimals).toBe(18);
  });
});
