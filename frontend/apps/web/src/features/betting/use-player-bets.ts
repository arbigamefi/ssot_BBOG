"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import type { BetsResponse } from "./responses";

/** The player's bets, newest first. */
export function usePlayerBets({ limit, player }: { limit: number; player?: string }) {
  const { chainId } = useRelease();
  return useQuery({
    enabled: Boolean(player),
    queryKey: ["ssot", "bets", "player", { chainId, limit, player }],
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), limit: String(limit) });
      const response = await fetch(`/api/bets/player/${player}?${params}`);
      if (!response.ok) throw new Error("player bets unavailable");
      return ((await response.json()) as BetsResponse).rows;
    },
    refetchInterval: 5_000,
    staleTime: 8_000
  });
}
