import * as React from "react";
import type { DomainBet } from "@ssot/ssot";
import type {
  GameHubRefundProof,
  GameHubSettlementProof,
  GameHubTerminalProof,
  SSOTGameHubAPI
} from "@ssot/ssot/sdk";

import { isTerminalBetState } from "../../betting/bet-state";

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
 * Shows a terminal bet's result once its proof is complete. While the table is still revealing the
 * number (`hold`) the proof is read ahead, but neither the result nor the next bet is opened.
 */
export function useGameResolutionEffect({
  terminalBet,
  hold = false,
  gameHub,
  setIsPending,
  setShowResult,
  setResultProof,
  reset
}: {
  terminalBet: DomainBet | null;
  hold?: boolean;
  gameHub: Pick<SSOTGameHubAPI, "getTerminalProof"> | undefined;
  setIsPending: React.Dispatch<React.SetStateAction<boolean>>;
  setShowResult: React.Dispatch<React.SetStateAction<boolean>>;
  setResultProof: React.Dispatch<React.SetStateAction<CasinoRoundResult | null>>;
  reset: () => void;
}) {
  // A new SDK must not read again a bet whose result was already shown.
  const provenBetIdRef = React.useRef<bigint | undefined>();
  const [proven, setProven] = React.useState<CasinoRoundResult | null>(null);

  React.useEffect(() => {
    if (!terminalBet || !isTerminalBetState(terminalBet.state)) return;
    if (provenBetIdRef.current === terminalBet.betId) return;
    setIsPending(true);

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const proof = await gameHub?.getTerminalProof(terminalBet.betId).catch(() => null);
      if (cancelled) return;
      const result = casinoRoundResult(terminalBet, proof);
      if (!result) {
        timer = setTimeout(() => void read(), PROOF_RETRY_MS);
        return;
      }
      provenBetIdRef.current = terminalBet.betId;
      setProven(result);
    };
    void read();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [terminalBet, gameHub, setIsPending]);

  // The bet is over and shown: free the stepper for the next one.
  const openBetId =
    terminalBet && isTerminalBetState(terminalBet.state) && !hold ? terminalBet.betId : null;
  React.useEffect(() => {
    if (openBetId != null) reset();
  }, [openBetId, reset]);

  // No auto-close: the result stays until the player acts (play again, share, or close). It only
  // ever opens for a fully settled round.
  React.useEffect(() => {
    if (openBetId == null || proven?.betId !== openBetId) return;
    setProven(null);
    setIsPending(false);
    setResultProof(proven);
    setShowResult(true);
  }, [openBetId, proven, setIsPending, setResultProof, setShowResult]);
}
