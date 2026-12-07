"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import type { BetsResponse } from "./responses";

/** The latest bets of every player, or of one game's, newest first. */
export function useRecentBets({
  enabled = true,
  gameId,
  limit
}: {
  enabled?: boolean;
  gameId?: string;
  limit: number;
}) {
  const { chainId } = useRelease();
  return useQuery({
    enabled,
    queryKey: ["ssot", "bets", "recent", { chainId, gameId, limit }],
    queryFn: async () => {
      const params = new URLSearchParams({ chainId: String(chainId), limit: String(limit) });
      if (gameId) params.set("gameId", gameId);
      const response = await fetch(`/api/bets/recent?${params}`);
      if (!response.ok) throw new Error("recent bets unavailable");
      return ((await response.json()) as BetsResponse).rows;
    },
    refetchInterval: 5_000,
    staleTime: 8_000
  });
}
