import { getCasinoFinancials } from "@ssot/bet-index/financials";
import type { DomainBet } from "@ssot/ssot";
import type { GameHubTerminalProof } from "@ssot/ssot/sdk";

import { isTerminalBetState } from "@ssot/bet-index/lifecycle";

export type BetStep = {
  key: "placed" | "randomReady" | "finalized" | "refunded" | "voided";
  done: boolean;
  /** Unix seconds, from the chain. */
  at?: number;
  txHash?: string;
};

/** The steps the bet takes: a refund never gets a number, and a void got one it could not settle. */
export function betSteps(
  bet: Pick<DomainBet, "state" | "placedAt" | "resolvedAt">,
  proof?: GameHubTerminalProof | null
): BetStep[] {
  const keys: BetStep["key"][] =
    bet.state === "refunded"
      ? ["placed", "refunded"]
      : ["placed", "randomReady", bet.state === "voided" ? "voided" : "finalized"];
  const last = keys.length - 1;
  const reached = isTerminalBetState(bet.state) ? last : bet.state === "randomReady" ? 1 : 0;
  const txHash = proof?.kind === "settled" ? proof.settlement.txHash : proof?.refund.txHash;
  return keys.map((key, index) => {
    const done = index <= reached;
    const at = index === 0 ? bet.placedAt : index === last && done ? bet.resolvedAt : undefined;
    return {
      key,
      done,
      ...(at ? { at } : {}),
      ...(index === last && done && txHash ? { txHash } : {})
    };
  });
}

/**
 * What a finished bet returned and its net result. A settlement needs its proven award and unused
 * stake; a void returns exactly the stake.
 */
export function betResult(
  bet: Pick<DomainBet, "state" | "stake">,
  proof?: GameHubTerminalProof | null
) {
  const settlement = proof?.kind === "settled" ? proof.settlement : undefined;
  const refund = proof && proof.kind !== "settled" ? proof.refund : undefined;
  const financials = getCasinoFinancials({
    state: bet.state,
    stake: bet.stake,
    payout: settlement?.payoutNet,
    refundAmount:
      bet.state === "voided" ? bet.stake : (settlement?.refundAmount ?? refund?.refundAmount)
  });
  return financials && { returned: financials.returned, net: financials.net };
}
