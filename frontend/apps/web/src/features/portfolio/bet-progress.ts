import { getCasinoFinancials } from "@ssot/bet-index/financials";
import type { DomainBet } from "@ssot/ssot";
import type { BetRow, GameHubEventRow } from "@ssot/ssot/indexer";

import { isTerminalBetState } from "../betting/bet-state";

/** The GameHub event that reached each step of a bet. */
const STEP_EVENTS = {
  placed: "BetPlaced",
  randomReady: "BetRandomReady",
  finalized: "BetFinalized",
  refunded: "BetRefunded",
  voided: "BetVoided"
} as const;

export type BetStepKey = keyof typeof STEP_EVENTS;

export type BetStep = {
  key: BetStepKey;
  done: boolean;
  /** Unix seconds, from the chain. */
  at?: number;
  txHash?: string;
};

function eventArgs(row: GameHubEventRow): Record<string, unknown> {
  try {
    return (JSON.parse(row.argsJson) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function unsigned(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (value === "") return undefined;
  try {
    return BigInt(value);
  } catch {
    return undefined;
  }
}

/** Whether a GameHub event belongs to the bet. */
export function matchesBetId(row: GameHubEventRow, betId: string) {
  const args = eventArgs(row);
  return unsigned(args.positionId ?? args.betId ?? args.id)?.toString() === betId;
}

/** The steps the bet takes: a refund never gets a number, and a void got one it could not settle. */
export function betSteps(
  state: string | undefined,
  bet: Pick<DomainBet, "placedAt" | "resolvedAt"> | null | undefined,
  events: readonly GameHubEventRow[]
): BetStep[] {
  const keys: BetStepKey[] =
    state === "refunded"
      ? ["placed", "refunded"]
      : ["placed", "randomReady", state === "voided" ? "voided" : "finalized"];
  const reached = isTerminalBetState(state)
    ? keys.length
    : state === "randomReady"
      ? 2
      : state === "placed"
        ? 1
        : 0;
  return keys.map((key, index) => {
    const done = index < reached;
    const at = !done
      ? undefined
      : index === 0
        ? bet?.placedAt
        : index === keys.length - 1
          ? bet?.resolvedAt
          : undefined;
    const txHash = events.find((event) => event.eventName === STEP_EVENTS[key])?.txHash;
    return { key, done, ...(at ? { at } : {}), ...(done && txHash ? { txHash } : {}) };
  });
}

/**
 * What a finished bet returned and its net result, from the amounts this browser has indexed. A
 * settlement needs its award and its unused stake; a void returns exactly the stake.
 */
export function betResult(
  state: string | undefined,
  bet: Pick<DomainBet, "stake"> | null | undefined,
  row: Pick<BetRow, "stake" | "payout" | "refundAmount"> | null | undefined,
  events: readonly GameHubEventRow[]
) {
  const terminal = [...events]
    .reverse()
    .find((event) =>
      [STEP_EVENTS.finalized, STEP_EVENTS.refunded, STEP_EVENTS.voided].includes(
        event.eventName as "BetFinalized"
      )
    );
  const args = terminal ? eventArgs(terminal) : {};
  const stake = bet?.stake ?? unsigned(row?.stake);
  const refund =
    state === "voided" ? stake : (unsigned(args.refundAmount) ?? unsigned(row?.refundAmount));
  const financials = getCasinoFinancials({
    state,
    stake,
    payout: unsigned(args.payoutNet) ?? unsigned(row?.payout),
    refundAmount: refund
  });
  return financials && { returned: financials.returned, net: financials.net };
}
