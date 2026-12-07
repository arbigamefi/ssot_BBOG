import type { Address, Hex } from "viem";

export type BetLifecycleState = "placed" | "randomReady" | "finalized" | "refunded" | "voided";

/**
 * How a settled bet's house edge was allocated (v1.6 HouseEdgeAllocated). Amounts are bigint strings
 * in the bet's asset; lpRetained + protocolFee + r0 + r1 + r2 = edge.
 */
export interface BetHouseEdgeAllocation {
  usedTurnover: string;
  houseEdgeBps: number;
  edge: string;
  operatorShare: string;
  lpRetained: string;
  protocolFee: string;
  /** Player rakeback (L0). */
  r0: string;
  /** First-level referrer (L1). */
  r1: string;
  /** Second-level referrer (L2). */
  r2: string;
}

/** One bet as JSON: amounts are bigint strings. */
export interface BetRow {
  id: string; // `${chainId}:${betId}`, unique within one GameHub
  chainId: number;
  /** The issuing deployment; bet IDs are local to one GameHub. */
  gameHub: Address;
  betId: string; // bigint string
  state: BetLifecycleState;
  gameId?: Hex;
  asset?: Address;
  player?: Address;
  /** Immutable direct referrer recorded when this bet was accepted. */
  referrerL1?: Address;
  /** Immutable second-level referrer recorded at the same time. */
  referrerL2?: Address;
  stake?: string;
  payout?: string;
  payoutGross?: string;
  refundAmount?: string;
  requestId?: string;
  randomHash?: Hex;
  terminalTxHash?: Hex;
  finalizedTxHash?: Hex;
  refundedTxHash?: Hex;
  /** GameHub BetVoided: the stake became a player payable and nothing was paid out (ADR-0037 §7.4). */
  voidedTxHash?: Hex;
  /** Who executed voidBet. */
  voidCaller?: Address;
  /** First 32 bytes of the failed settlement attempt's revert data inside voidBet. */
  voidSettlementErrorPrefix?: Hex;
  placedBlock?: number;
  placedAt?: number;
  refundDeadline?: number;
  updatedBlock: number;
  lastTxHash: Hex;
  lastEventName: string;
  updatedAt: number;
  /** From the server's bet index; absent for refunds and unsettled bets. */
  houseEdge?: BetHouseEdgeAllocation;
}
