"use client";

import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address } from "@ssot/ssot/sdk";

import { useSSOTSDK } from "../../ssot/sdk";
import { useSendTx } from "../tx/use-send-tx";

export const PLAYER_PAYABLE_KEY = ["ssot", "playerPayable"] as const;
// Claims refetch on their own; the interval only covers what other players' bets add.
export const CLAIM_REFETCH_MS = 20_000;

/**
 * One pool's debt to a player: stakes returned by voids and payouts that could not be transferred
 * at settlement. The claim always pays the player, so any connected wallet may send it.
 */
export function usePlayerPayable({
  chainId,
  poolId,
  player
}: {
  chainId: number;
  poolId: number | undefined;
  player: Address | undefined;
}) {
  const { sdk } = useSSOTSDK();
  const sameChain = sdk?.release.chainId === chainId;
  return useQuery({
    queryKey: [...PLAYER_PAYABLE_KEY, chainId, poolId, player?.toLowerCase()],
    enabled: Boolean(sdk && sameChain && poolId != null && player),
    queryFn: () => sdk!.bank.getPlayerPayable(poolId!, player!),
    refetchInterval: CLAIM_REFETCH_MS
  });
}

export function useClaimPlayerPayable({
  chainId,
  poolId,
  player,
  amountLabel
}: {
  chainId: number;
  poolId: number | undefined;
  player: Address | undefined;
  amountLabel: string;
}) {
  const t = useTranslations("portfolio.claims.payable");
  const { sdk } = useSSOTSDK();
  const queryClient = useQueryClient();
  const { send, sending } = useSendTx();
  const claim = async () => {
    if (!sdk || poolId == null || !player) return;
    await send(
      () => sdk.bank.claimPlayerPayable(poolId, player),
      () => t("claimed", { amount: amountLabel })
    );
    await queryClient.invalidateQueries({ queryKey: [...PLAYER_PAYABLE_KEY, chainId] });
  };
  return { claim, claiming: sending };
}
