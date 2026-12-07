import * as React from "react";
import type { DomainBet } from "@ssot/ssot";
import type { GameHubTerminalProof, SSOTGameHubAPI } from "@ssot/ssot/sdk";
import type { SSOTDb } from "@ssot/ssot/indexer";

import { isTerminalBetState, type TerminalBetState } from "../../betting/bet-state";
import {
  findIndexedBetById,
  isTerminalIndexedBet,
  readTerminalProof,
  type RefundProof,
  type SettlementProof,
  type TerminalProof,
  type IndexedBetSummary
} from "./reconciliation";

type CasinoRoundResultBase = {
  betId: bigint;
  requestId: bigint;
  randomHash: `0x${string}`;
  player: `0x${string}`;
  stake: bigint;
  vrfFeeCharged?: bigint;
  resolvedAt?: number;
};

type CompleteSettlementProof = SettlementProof & { payoutNet: bigint; refundAmount: bigint };
type CompleteRefundProof = RefundProof & { refundAmount: bigint };

export type CasinoRoundIndexingResult = CasinoRoundResultBase & {
  kind: "indexing";
  settlement?: SettlementProof;
  refund?: RefundProof;
};

export type CasinoRoundSettledResult = CasinoRoundResultBase & {
  kind: "settled";
  settlement: CompleteSettlementProof;
};

export type CasinoRoundRefundedResult = CasinoRoundResultBase & {
  kind: "refunded";
  refund: CompleteRefundProof;
};

/** The result arrived but could not be settled; the stake became a claimable player balance. */
export type CasinoRoundVoidedResult = CasinoRoundResultBase & {
  kind: "voided";
  refund: CompleteRefundProof;
};

export type CasinoTerminalRoundResult =
  | CasinoRoundSettledResult
  | CasinoRoundRefundedResult
  | CasinoRoundVoidedResult;

export type CasinoRoundResult =
  | CasinoRoundIndexingResult
  | CasinoRoundSettledResult
  | CasinoRoundRefundedResult
  | CasinoRoundVoidedResult;

function hasCompleteSettlement(
  settlement: SettlementProof | undefined
): settlement is CompleteSettlementProof {
  return settlement?.payoutNet != null && settlement.refundAmount != null;
}

function hasCompleteRefund(refund: RefundProof | undefined): refund is CompleteRefundProof {
  return refund?.refundAmount != null;
}

export function isCasinoTerminalRoundResult(
  result: CasinoRoundResult | null | undefined
): result is CasinoTerminalRoundResult {
  if (result?.kind === "settled") return hasCompleteSettlement(result.settlement);
  if (result?.kind === "refunded" || result?.kind === "voided")
    return hasCompleteRefund(result.refund);
  return false;
}

function buildIndexingRoundResult({
  bet,
  settlement,
  refund
}: {
  bet: DomainBet;
  settlement?: SettlementProof;
  refund?: RefundProof;
}): CasinoRoundIndexingResult {
  return {
    kind: "indexing",
    betId: bet.betId,
    requestId: bet.requestId,
    randomHash: bet.randomHash,
    player: bet.player,
    stake: bet.stake,
    vrfFeeCharged: bet.vrfFeeCharged,
    resolvedAt: bet.resolvedAt,
    settlement,
    refund
  };
}

function buildSettledRoundResult({
  bet,
  settlement
}: {
  bet: DomainBet;
  settlement: CompleteSettlementProof;
}): CasinoRoundSettledResult {
  return {
    kind: "settled",
    betId: bet.betId,
    requestId: bet.requestId,
    randomHash: bet.randomHash,
    player: bet.player,
    stake: bet.stake,
    vrfFeeCharged: bet.vrfFeeCharged,
    resolvedAt: bet.resolvedAt,
    settlement
  };
}

function buildReturnedStakeRoundResult({
  bet,
  kind,
  refund
}: {
  bet: DomainBet;
  kind: "refunded" | "voided";
  refund: CompleteRefundProof;
}): CasinoRoundRefundedResult | CasinoRoundVoidedResult {
  return {
    kind,
    betId: bet.betId,
    requestId: bet.requestId,
    randomHash: bet.randomHash,
    player: bet.player,
    stake: bet.stake,
    vrfFeeCharged: bet.vrfFeeCharged,
    resolvedAt: bet.resolvedAt,
    refund
  };
}

export function isTerminalDomainBet(
  bet: DomainBet | null | undefined
): bet is DomainBet & { state: TerminalBetState } {
  return isTerminalBetState(bet?.state);
}

export function buildCasinoRoundResult({
  bet,
  settlement,
  refund
}: {
  bet: DomainBet;
  settlement?: SettlementProof;
  refund?: RefundProof;
}): CasinoRoundResult {
  if (bet.state === "refunded" || bet.state === "voided") {
    return hasCompleteRefund(refund)
      ? buildReturnedStakeRoundResult({ bet, kind: bet.state, refund })
      : buildIndexingRoundResult({ bet, refund });
  }

  return hasCompleteSettlement(settlement)
    ? buildSettledRoundResult({ bet, settlement })
    : buildIndexingRoundResult({ bet, settlement });
}

export function isCompleteTerminalProof(
  proof: TerminalProof | GameHubTerminalProof | null | undefined
) {
  if (!proof) return false;
  if (proof.kind === "settled") return hasCompleteSettlement(proof.settlement);
  return proof.refund.refundAmount != null;
}

export async function resolveCasinoTerminalProof({
  terminalBet,
  recentBets,
  db,
  gameHub
}: {
  terminalBet: DomainBet;
  recentBets: readonly IndexedBetSummary[];
  db: Pick<SSOTDb, "gameHubEvents"> | undefined;
  gameHub: Pick<SSOTGameHubAPI, "getTerminalProof"> | undefined;
}): Promise<TerminalProof | GameHubTerminalProof | null> {
  const indexedBet = findIndexedBetById(recentBets, terminalBet.betId);
  let indexedProof: TerminalProof | null = null;
  if (isTerminalIndexedBet(indexedBet)) {
    indexedProof = await readTerminalProof({
      db,
      betId: terminalBet.betId,
      txHash: indexedBet?.lastTxHash
    });
  }

  try {
    const directProof = (await gameHub?.getTerminalProof(terminalBet.betId)) ?? null;
    // Indexed terminal amounts prove settlement, not a cash transfer. Enrich from the full
    // transaction when possible, while preserving indexed metadata if RPC history is unavailable.
    if (isCompleteTerminalProof(indexedProof) && indexedProof) {
      if (indexedProof.kind === "settled" && directProof?.kind === "settled") {
        if (
          directProof.settlement.txHash?.toLowerCase() !==
          indexedProof.settlement.txHash?.toLowerCase()
        ) {
          return isCompleteTerminalProof(directProof) ? directProof : indexedProof;
        }
        return {
          kind: "settled",
          settlement: { ...indexedProof.settlement, payment: directProof.settlement.payment }
        };
      }
      if (
        (indexedProof.kind === "refunded" || indexedProof.kind === "voided") &&
        directProof?.kind === indexedProof.kind
      ) {
        if (
          directProof.refund.txHash?.toLowerCase() !== indexedProof.refund.txHash?.toLowerCase()
        ) {
          return isCompleteTerminalProof(directProof) ? directProof : indexedProof;
        }
        const refund = { ...indexedProof.refund, payment: directProof.refund.payment };
        return indexedProof.kind === "voided"
          ? { kind: "voided", refund }
          : { kind: "refunded", refund };
      }
      return indexedProof;
    }
    return isCompleteTerminalProof(directProof) ? directProof : null;
  } catch {
    return isCompleteTerminalProof(indexedProof) ? indexedProof : null;
  }
}

/**
 * Shows a terminal bet's result once its proof is complete. While the table is still revealing the
 * number (`hold`) the proof is read ahead, but neither the result nor the next bet is opened.
 */
export function useGameResolutionEffect({
  terminalBet,
  hold = false,
  recentBets,
  db,
  gameHub,
  setIsPending,
  setShowResult,
  setResultProof,
  reset
}: {
  terminalBet: DomainBet | null;
  hold?: boolean;
  recentBets: readonly IndexedBetSummary[];
  db: Pick<SSOTDb, "gameHubEvents"> | undefined;
  gameHub: Pick<SSOTGameHubAPI, "getTerminalProof"> | undefined;
  setIsPending: React.Dispatch<React.SetStateAction<boolean>>;
  setShowResult: React.Dispatch<React.SetStateAction<boolean>>;
  setResultProof: React.Dispatch<React.SetStateAction<CasinoRoundResult | null>>;
  reset: () => void;
}) {
  const latestBetIdRef = React.useRef<bigint | undefined>();
  const provenBetIdRef = React.useRef<bigint | undefined>();
  const [proven, setProven] = React.useState<CasinoTerminalRoundResult | null>(null);
  const proofTimerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>();

  React.useEffect(() => {
    if (!isTerminalDomainBet(terminalBet)) return;

    if (latestBetIdRef.current !== terminalBet.betId) {
      latestBetIdRef.current = terminalBet.betId;
      provenBetIdRef.current = undefined;
      setProven(null);
      setIsPending(true);

      if (proofTimerRef.current) clearTimeout(proofTimerRef.current);
    }

    let cancelled = false;
    const resolveProof = async () => {
      if (provenBetIdRef.current === terminalBet.betId) return;

      const proof = await resolveCasinoTerminalProof({
        terminalBet,
        recentBets,
        db,
        gameHub
      });
      if (cancelled) return;
      if (!proof) {
        proofTimerRef.current = setTimeout(() => void resolveProof(), 1_500);
        return;
      }

      const result =
        proof.kind === "settled"
          ? buildCasinoRoundResult({ bet: terminalBet, settlement: proof.settlement })
          : buildCasinoRoundResult({ bet: terminalBet, refund: proof.refund });

      if (!isCasinoTerminalRoundResult(result)) {
        proofTimerRef.current = setTimeout(() => void resolveProof(), 1_500);
        return;
      }

      provenBetIdRef.current = terminalBet.betId;
      setProven(result);
    };

    void resolveProof();
    return () => {
      cancelled = true;
      if (proofTimerRef.current) clearTimeout(proofTimerRef.current);
    };
  }, [terminalBet, recentBets, db, gameHub, setIsPending]);

  // The bet is over and shown: free the stepper for the next one.
  const openBetId = isTerminalDomainBet(terminalBet) && !hold ? terminalBet.betId : null;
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

  React.useEffect(
    () => () => {
      if (proofTimerRef.current) clearTimeout(proofTimerRef.current);
    },
    []
  );
}
