"use client";

import * as React from "react";
import type { DomainBet } from "@ssot/ssot";
import type {
  GameHubRefundProof,
  GameHubSettlementProof,
  GameHubTerminalProof,
  SSOTGameHubAPI
} from "@ssot/ssot/sdk";

const PROOF_RETRY_MS = 1_500;

/**
 * A finished bet with every amount its receipt prints. A void's result arrived but could not be
 * settled: the stake became a claimable player balance.
 */
export type CasinoRoundResult = Pick<DomainBet, "betId" | "requestId" | "randomHash" | "stake"> &
  (
    | {
        kind: "settled";
        settlement: GameHubSettlementProof & { payoutNet: bigint; refundAmount: bigint };
      }
    | { kind: "refunded" | "voided"; refund: GameHubRefundProof & { refundAmount: bigint } }
  );

/** The bet's result, or null while the proof lacks an amount. */
export function casinoRoundResult(
  { betId, requestId, randomHash, stake }: DomainBet,
  proof: GameHubTerminalProof | null | undefined
): CasinoRoundResult | null {
  const bet = { betId, requestId, randomHash, stake };
  if (proof?.kind === "settled") {
    const { payoutNet, refundAmount } = proof.settlement;
    if (payoutNet == null || refundAmount == null) return null;
    return {
      ...bet,
      kind: "settled",
      settlement: { ...proof.settlement, payoutNet, refundAmount }
    };
  }
  const refundAmount = proof?.refund.refundAmount;
  if (!proof || refundAmount == null) return null;
  return { ...bet, kind: proof.kind, refund: { ...proof.refund, refundAmount } };
}

/**
 * The result of a finished bet, with its proof, for the receipt to print. While the table is still
 * showing the number (`hold`) the proof is read ahead and kept back.
 */
export function useResult({
  bet,
  hold,
  gameHub
}: {
  bet: DomainBet | null;
  hold: boolean;
  gameHub: Pick<SSOTGameHubAPI, "getTerminalProof"> | undefined;
}): CasinoRoundResult | null {
  const [result, setResult] = React.useState<CasinoRoundResult | null>(null);
  const known = bet != null && result?.betId === bet.betId;

  React.useEffect(() => {
    if (!bet || !gameHub || known) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const proof = await gameHub.getTerminalProof(bet.betId).catch(() => null);
      if (cancelled) return;
      const complete = casinoRoundResult(bet, proof);
      if (complete) setResult(complete);
      else timer = setTimeout(() => void read(), PROOF_RETRY_MS);
    };
    void read();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bet, gameHub, known]);

  return known && !hold ? result : null;
}
