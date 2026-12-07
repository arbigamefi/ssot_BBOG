import type { Address, Hex } from "viem";
import type {
  GovernanceTimelockDelayChange,
  GovernanceTimelockDelayChangesQuery,
  GovernanceTimelockEvent,
  GovernanceTimelockOperation,
  GovernanceTimelockOperationsQuery
} from "./governance.js";
import type { VaultProviderLedgerAction } from "./vault-ledger.js";

export type BetLifecycleState = "placed" | "randomReady" | "finalized" | "refunded" | "voided";

/** GameHub events that move a bet through its lifecycle. */
export type GameHubLifecycleEventName =
  | "BetPlaced"
  | "BetRandomReady"
  | "BetFinalized"
  | "BetRefunded"
  | "BetVoided";

/** Risk decisions the GameHub records for the operations page; they belong to no single bet. */
export type GameHubOperatorEventName = "VoidWindowOpened" | "GameDisabled";

/**
 * GameHub events the index stores. A v1.6 GameHub also emits HouseEdgeAllocated when it settles a
 * bet: it annotates the bet and never changes its lifecycle.
 */
export type GameHubEventName =
  | GameHubLifecycleEventName
  | "HouseEdgeAllocated"
  | GameHubOperatorEventName;

export type BetIndexEvent = {
  chainId: number;
  gameHub: Address;
  blockNumber: bigint;
  /** Chain block timestamp in milliseconds when available. */
  blockTimestamp?: number;
  txHash: Hex;
  logIndex: number;
  eventName: GameHubEventName;
  args: Record<string, unknown>;
};

export type GameHubOperatorEventBase = {
  chainId: number;
  gameHub: Address;
  blockNumber: number;
  /** Chain block timestamp in milliseconds when available. */
  blockTimestamp?: number;
  txHash: Hex;
  logIndex: number;
  caller: Address;
};

export type GameHubOperatorEvent =
  | (GameHubOperatorEventBase & {
      eventName: "VoidWindowOpened";
      poolId: string;
      bank: Address;
      /** Unix seconds: bets of this Bank requested at or before it may be voided 24 hours after their request. */
      cohortEnd: string;
    })
  | (GameHubOperatorEventBase & { eventName: "GameDisabled"; gameId: Hex });

/**
 * How a settled bet's house edge was allocated, from the GameHub's HouseEdgeAllocated event (v1.6).
 * Amounts are bigint strings in the bet's asset; lpRetained + protocolFee + r0 + r1 + r2 = edge.
 */
export type BetHouseEdgeAllocation = {
  /** Stake less the refunded part. */
  usedTurnover: string;
  houseEdgeBps: number;
  edge: string;
  /** The operator's half of the edge, which pays referrals and the protocol fee. */
  operatorShare: string;
  lpRetained: string;
  protocolFee: string;
  /** Player rakeback (L0). */
  r0: string;
  /** First-level referrer (L1). */
  r1: string;
  /** Second-level referrer (L2). */
  r2: string;
};

export type BetRow = {
  /** `${chainId}:${gameHub}:${betId}`. Bet ids restart at 1 in every GameHub deployment. */
  id: string;
  chainId: number;
  /** The GameHub that issued the bet; with chainId and betId it identifies the bet. */
  gameHub: Address;
  betId: string;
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
  /** Set by GameHub `BetVoided`: the stake was booked as a player payable, nothing was paid out. */
  voidedTxHash?: Hex;
  /** Who executed `voidBet`. */
  voidCaller?: Address;
  /** First 32 bytes of the settlement attempt's revert data inside `voidBet`. */
  voidSettlementErrorPrefix?: Hex;
  placedBlock?: number;
  placedAt?: number;
  /** Immutable on-chain refund eligibility, in milliseconds. */
  refundDeadline?: number;
  updatedBlock: number;
  lastTxHash: Hex;
  lastEventName: string;
  updatedAt: number;
  /**
   * Read from the indexed HouseEdgeAllocated event; writeBetRows does not store it.
   * Absent for refunds, unsettled bets, or an incomplete receipt index.
   */
  houseEdge?: BetHouseEdgeAllocation;
};

export type VaultProviderLedgerRow = {
  id: string;
  chainId: number;
  poolId: string;
  owner: Address;
  bank: Address;
  asset: Address;
  action: VaultProviderLedgerAction;
  txHash: Hex;
  blockNumber: number;
  logIndex: number;
  timestamp?: number;
  assets?: string;
  vault: Address;
  depositId: string;
  percent?: string;
  withdrawAfter?: string;
  receiver?: Address;
  caller?: Address;
  updatedAt: number;
};

export type VaultProviderLedgerRange = {
  chainId: number;
  vault: Address;
  fromBlock: bigint;
  toBlock: bigint;
  rows: readonly VaultProviderLedgerRow[];
};

export type BetIndexQuery = {
  chainId: number;
  limit: number;
  /** Only bets from this GameHub deployment; all deployments on the chain when omitted. */
  gameHub?: Address;
  asset?: Address;
  gameId?: Hex;
  player?: Address;
  affiliate?: Address;
};

export type BetIndexReceiptQuery = {
  betId: string | number | bigint;
  chainId: number;
  gameHub: Address;
};

export type VaultProviderLedgerQuery = {
  chainId: number;
  limit: number;
  owner: Address;
  /** Vault identity scopes NFT activity, independently of pool display IDs. */
  vault: Address;
  beforeBlock?: number;
  beforeLogIndex?: number;
  endBlock?: number;
};

export type GameHubOperatorEventQuery = {
  chainId: number;
  gameHub: Address;
  limit: number;
  eventName?: GameHubOperatorEventName;
};

/** Counts and amounts over a set of bets. Amounts are bigint strings in the asset. */
export type BetIndexTotals = {
  betCount: number;
  settledCount: number;
  /** Finalized bets whose payout exceeded the stake (a net win). */
  wonCount: number;
  uniquePlayers: number;
  turnover: string;
  payout: string;
  payoutGross: string;
};

export type BetIndexAffiliateStats = Omit<BetIndexTotals, "wonCount" | "uniquePlayers"> & {
  affiliate: Address;
};

export type BetIndexCasinoStats = BetIndexTotals & { asset: Address };

export type BetIndexGameVolume = BetIndexCasinoStats & { gameId: Hex };

export type BetIndexCasinoTimeseriesPoint = BetIndexCasinoStats & { date: string };

export type BetIndexCursor = {
  chainId: number;
  source: string;
  cursorKey: string;
  blockNumber: bigint;
};

export type BetIndexStore = {
  /** All placed or random-ready bets without a recorded terminal event, for timeout and void recovery. */
  getUnresolvedBetIds: (query: {
    chainId: number;
    gameHub: Address;
    afterBetId: bigint;
    limit: number;
  }) => Promise<bigint[]>;
  initializeSchema: () => Promise<void>;
  writeGameHubEvents: (events: readonly BetIndexEvent[]) => Promise<BetRow[]>;
  writeBetRows: (rows: readonly BetRow[]) => Promise<BetRow[]>;
  writeVaultProviderLedgerRows: (
    rows: readonly VaultProviderLedgerRow[]
  ) => Promise<VaultProviderLedgerRow[]>;
  replaceVaultProviderLedgerRange: (
    range: VaultProviderLedgerRange
  ) => Promise<VaultProviderLedgerRow[]>;
  getRecentBets: (query: BetIndexQuery) => Promise<BetRow[]>;
  getBet: (query: BetIndexReceiptQuery) => Promise<BetRow | null>;
  getPlayerBets: (
    query: Required<Pick<BetIndexQuery, "chainId" | "limit" | "player">> &
      Pick<BetIndexQuery, "gameHub">
  ) => Promise<BetRow[]>;
  getVaultProviderLedger: (query: VaultProviderLedgerQuery) => Promise<VaultProviderLedgerRow[]>;
  getAffiliateBets: (
    query: Required<Pick<BetIndexQuery, "chainId" | "limit" | "affiliate">> &
      Pick<BetIndexQuery, "asset" | "gameHub">
  ) => Promise<BetRow[]>;
  getAffiliateStats: (
    query: Required<Pick<BetIndexQuery, "chainId" | "affiliate">> &
      Pick<BetIndexQuery, "asset" | "gameHub">
  ) => Promise<BetIndexAffiliateStats>;
  getCasinoStats: (
    query: {
      asset: Address;
      chainId: number;
      /** Optional unix-seconds lower bound on chain placement time (windowed stats). */
      since?: number;
    } & Pick<BetIndexQuery, "gameHub">
  ) => Promise<BetIndexCasinoStats>;
  getGameVolumes: (
    query: {
      asset: Address;
      chainId: number;
      /** Optional unix-seconds lower bound on chain placement time (windowed volume). */
      since?: number;
    } & Pick<BetIndexQuery, "gameHub">
  ) => Promise<BetIndexGameVolume[]>;
  getCasinoTimeseries: (
    query: {
      asset: Address;
      chainId: number;
      days: number;
      /** Optional game filter — when set, groups daily volume for that game only. */
      gameId?: Hex;
    } & Pick<BetIndexQuery, "gameHub">
  ) => Promise<BetIndexCasinoTimeseriesPoint[]>;
  /** VoidWindowOpened and GameDisabled of one GameHub, newest first. */
  getGameHubOperatorEvents: (query: GameHubOperatorEventQuery) => Promise<GameHubOperatorEvent[]>;
  writeGovernanceTimelockEvents: (events: readonly GovernanceTimelockEvent[]) => Promise<void>;
  /** Timelock operations in schedule order, each call of a batch on its own row. */
  getGovernanceTimelockOperations: (
    query: GovernanceTimelockOperationsQuery
  ) => Promise<GovernanceTimelockOperation[]>;
  getGovernanceTimelockDelayChanges: (
    query: GovernanceTimelockDelayChangesQuery
  ) => Promise<GovernanceTimelockDelayChange[]>;
  getCursor: (chainId: number, source: string, cursorKey: string) => Promise<bigint | null>;
  setCursor: (cursor: BetIndexCursor) => Promise<void>;
  close?: () => Promise<void>;
};
