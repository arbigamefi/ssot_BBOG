import type { Address, Hex } from "viem";
import type { BetRow } from "@ssot/bet-index/types";

import type { AffiliateBetsResponse, BetsResponse } from "../../features/betting/responses";
import { getServerBetIndexStore } from "../bet-index-store";
import { getActiveGameHub } from "./active-game-hub";

// Every visitor of a page polls the same feed, so they share one read of it.
const RECENT_TTL_MS = 8_000;
const recent = new Map<string, { expiresAt: number; rows: BetRow[] }>();

/** The bet index and the hub it is read through; a list without them is unavailable, not empty. */
function activeIndex(chainId: number) {
  const store = getServerBetIndexStore();
  const gameHub = getActiveGameHub(chainId);
  if (!store || !gameHub) throw new Error("The bet index is unavailable.");
  return { store, gameHub };
}

export async function queryRecentBets({
  chainId,
  gameId,
  limit
}: {
  chainId: number;
  gameId?: Hex;
  limit: number;
}): Promise<BetsResponse> {
  const { store, gameHub } = activeIndex(chainId);
  const now = Date.now();
  for (const [key, entry] of recent) if (entry.expiresAt <= now) recent.delete(key);
  const key = `${chainId}:${gameId ?? "*"}:${limit}`;
  const cached = recent.get(key);
  if (cached) return { rows: cached.rows };
  const rows = await store.getRecentBets({ chainId, gameHub, gameId, limit });
  recent.set(key, { expiresAt: now + RECENT_TTL_MS, rows });
  return { rows };
}

export async function queryPlayerBets({
  chainId,
  limit,
  player
}: {
  chainId: number;
  limit: number;
  player: Address;
}): Promise<BetsResponse> {
  const { store, gameHub } = activeIndex(chainId);
  return { rows: await store.getPlayerBets({ chainId, gameHub, limit, player }) };
}

export async function queryAffiliateBets({
  affiliate,
  chainId,
  limit
}: {
  affiliate: Address;
  chainId: number;
  limit: number;
}): Promise<AffiliateBetsResponse> {
  const { store, gameHub } = activeIndex(chainId);
  const [rows, { betCount, turnover }] = await Promise.all([
    store.getAffiliateBets({ affiliate, chainId, gameHub, limit }),
    store.getAffiliateStats({ affiliate, chainId, gameHub })
  ]);
  return { rows, stats: { betCount, turnover } };
}
