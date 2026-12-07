"use client";

import { useQuery } from "@tanstack/react-query";

import { useRelease } from "../../ssot/release/release-provider";
import { useSSOTSDK } from "../../ssot/sdk";
import { isTerminalBetState } from "@ssot/bet-index/lifecycle";

const POLL_MS = 5_000;

/** The bet from the chain, and once it is finished what it paid. */
export function useBet(betId: string) {
  const { sdk } = useSSOTSDK();
  const { chainId } = useRelease();
  const gameHub = sdk?.release.contracts.gameHub;
  const id = /^\d+$/.test(betId) ? BigInt(betId) : undefined;
  const bet = useQuery({
    queryKey: ["ssot", "getBet", chainId, gameHub, betId],
    enabled: sdk != null && id !== undefined,
    queryFn: () => sdk!.gameHub.getBet(id!).catch(() => null),
    // A finished bet never changes.
    refetchInterval: (query) => (isTerminalBetState(query.state.data?.state) ? false : POLL_MS)
  });
  const proof = useQuery({
    queryKey: ["ssot", "terminalProof", chainId, gameHub, betId],
    enabled: sdk != null && isTerminalBetState(bet.data?.state),
    queryFn: () => sdk!.gameHub.getTerminalProof(id!).catch(() => null),
    refetchInterval: (query) => (query.state.data ? false : POLL_MS)
  });
  return {
    bet: bet.data ?? null,
    proof: proof.data ?? null,
    loading: id !== undefined && bet.isPending,
    refetch: () => void bet.refetch()
  };
}
