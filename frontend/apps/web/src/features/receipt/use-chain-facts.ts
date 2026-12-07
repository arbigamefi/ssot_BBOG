"use client";

import { useQuery } from "@tanstack/react-query";

import { useSSOTSDK } from "../../ssot/sdk";
import { readCasinoOutcome } from "../casino/room/outcome";
import type { ReceiptPageBet } from "./receipt-page-model";

/**
 * What the chain holds beyond the index: the randomness fee charged and what the game drew. Read
 * only for a bet of the release this site runs, whose GameHub the SDK reads.
 */
export function useChainFacts(bet: ReceiptPageBet) {
  const { sdk } = useSSOTSDK();
  const sameHub = Boolean(
    sdk &&
    bet.gameHub &&
    sdk.release.chainId === bet.chainId &&
    sdk.release.contracts.gameHub === bet.gameHub
  );
  return useQuery({
    queryKey: ["receipt", "chain", bet.chainId, bet.gameHub, bet.betId],
    enabled: sameHub,
    staleTime: Infinity,
    retry: 3,
    queryFn: async () => {
      const gameHub = sdk!.gameHub;
      const onChain = await gameHub.getBet(BigInt(bet.betId));
      const outcome = await readCasinoOutcome({ gameHub, bet: onChain, gameSlug: bet.gameSlug });
      return { fee: onChain.vrfFeeCharged, outcome };
    }
  });
}
