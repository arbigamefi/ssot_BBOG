"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { DomainBet } from "@ssot/ssot";

import { useSSOTSDK } from "../../ssot/sdk";
import { useSendTx } from "../tx/use-send-tx";

/** What can be done about a bet that is still open. */
export function useOpenBet(bet: DomainBet, onSent: () => void) {
  const t = useTranslations("portfolio.bet");
  const { sdk } = useSSOTSDK();
  const { send, sending } = useSendTx();
  const { betId } = bet;
  const status = useQuery({
    queryKey: ["ssot", "voidStatus", sdk?.release.chainId, betId.toString()],
    enabled: sdk != null,
    queryFn: () => sdk!.gameHub.getVoidStatus(betId),
    refetchInterval: 30_000
  });

  const act = async (sent: Promise<unknown>) => {
    await sent;
    onSent();
    void status.refetch();
  };
  return {
    checked: !status.isPending,
    /** A result that arrived but is not booked can no longer be refunded; it settles or is voided. */
    stuck: status.data?.resultReceived ? status.data : undefined,
    refundable: !bet.refundDeadline || Date.now() >= bet.refundDeadline * 1000,
    refund: () =>
      sdk &&
      void act(
        send(
          () => sdk.gameHub.refund(betId),
          () => t("toast.refunded")
        )
      ),
    settle: () =>
      sdk &&
      void act(
        send(
          () => sdk.gameHub.finalize(betId),
          () => t("toast.settled")
        )
      ),
    voidBet: () =>
      sdk &&
      void act(
        send(
          () => sdk.gameHub.voidBet(betId),
          ({ outcome }) =>
            t(
              outcome === "settled" || outcome === "voided"
                ? `void.toast.${outcome}`
                : "void.toast.sent"
            )
        )
      ),
    sending
  };
}
