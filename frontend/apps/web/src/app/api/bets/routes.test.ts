import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetRateLimitBucketsForTests } from "../../../server/http/rate-limit";

const lists = vi.hoisted(() => ({
  queryRecentBets: vi.fn(),
  queryPlayerBets: vi.fn(),
  queryAffiliateBets: vi.fn()
}));
vi.mock("../../../server/betting/bet-lists", () => lists);

import { GET as recent } from "./recent/route";
import { GET as player } from "./player/[address]/route";
import { GET as affiliate } from "./affiliate/[address]/route";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const GAME_ID = `0x${"aa".repeat(32)}`;
const request = (query = "") => new Request(`http://localhost/api/bets?chainId=84532${query}`);
const at = (address: string) => ({ params: Promise.resolve({ address }) });

describe("GET /api/bets", () => {
  beforeEach(() => {
    __resetRateLimitBucketsForTests();
    delete process.env.BETS_RECENT_RATE_LIMIT_PER_MINUTE;
    for (const list of Object.values(lists)) list.mockReset().mockResolvedValue({ rows: [] });
  });

  it("reads each list with what the request asks for", async () => {
    const response = await recent(request(`&limit=3&gameId=${GAME_ID}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ rows: [] });
    expect(lists.queryRecentBets).toHaveBeenCalledWith({
      chainId: 84532,
      gameId: GAME_ID,
      limit: 3
    });
    await player(request("&limit=7"), at(ADDRESS));
    expect(lists.queryPlayerBets).toHaveBeenCalledWith({
      chainId: 84532,
      limit: 7,
      player: ADDRESS
    });
    await affiliate(request(), at(ADDRESS));
    expect(lists.queryAffiliateBets).toHaveBeenCalledWith({
      affiliate: ADDRESS,
      chainId: 84532,
      limit: 100
    });
  });

  it("refuses what is malformed before reading", async () => {
    for (const response of [
      await recent(request("&gameId=0x1234")),
      await player(request(), at("not-an-address")),
      await affiliate(request(), at("not-an-address"))
    ]) {
      expect(response.status).toBe(400);
      expect(((await response.json()) as any).error.code).toBe("BAD_REQUEST");
    }
    for (const list of Object.values(lists)) expect(list).not.toHaveBeenCalled();
  });

  it("answers an unreadable list as unavailable, never as empty, without the cause", async () => {
    for (const list of Object.values(lists))
      list.mockRejectedValue(new Error("postgres://secret@host"));
    for (const response of [
      await recent(request()),
      await player(request(), at(ADDRESS)),
      await affiliate(request(), at(ADDRESS))
    ]) {
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: { code: "BETS_UNAVAILABLE", message: "Bets are unavailable." }
      });
    }
  });

  it("limits how often one reader asks", async () => {
    process.env.BETS_RECENT_RATE_LIMIT_PER_MINUTE = "1";
    expect((await recent(request())).status).toBe(200);
    const response = await recent(request());
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBeTruthy();
  });
});
