export type LPStatus =
  | "ready"
  | "busy"
  | "unbookedResult"
  | "invalidAccounting"
  | "unavailable"
  | "coolingDown"
  | "noLiquidity";

/** Authoritative two-custodian accounting at one block; NFT counts are not capital. */
export interface DomainBankSnapshot {
  chainId: number;
  poolId: number;
  asset: `0x${string}`;
  bank: `0x${string}`;
  vault: `0x${string}`;
  L: bigint;
  P: bigint;
  R: bigint;
  K: bigint;
  G: bigint;
  bankCash: bigint;
  vaultCash: bigint;
  bankSurplus: bigint;
  vaultSurplus: bigint;
  accountingValid: boolean;
  lpStatus: LPStatus;
  unbookedResultCount: bigint;
  /**
   * PoolRegistry.isPoolActive at the same block. False means the pool takes no new bets: either
   * betting has not started (ADR-0037 §9 D1) or it was stopped. LP deposits follow riskInPaused only.
   */
  poolActive: boolean;
  openHolds: bigint;
  maxOpenHolds: bigint;
  minBetAmount: bigint;
  lpFreeCapital: bigint;
  playerPayableTotal: bigint;
  riskInPaused: boolean;
  riskReserveBps: number;
  riskReserve: bigint;
  riskFree: bigint;
  /** These buffers govern optional PF/XP outflows, never NFT withdrawal quotes. */
  withdrawalBufferBps: number;
  withdrawalBuffer: bigint;
  protocolFeesPayable: bigint;
  externalPayablesTotal: bigint;
  totalTurnover: bigint;
  totalPayoutGross: bigint;
  totalPayoutNet: bigint;
  totalRefunded: bigint;
  totalFeeOnPayout: bigint;
  totalProtocolFeeAccrued: bigint;
  totalBetsHeld: bigint;
  totalBetsSettled: bigint;
  totalBetsRefunded: bigint;
  totalBetsVoided: bigint;
  /** Stakes a void returned as player payables (ADR-0037 §7.4); the VRF fee is not refunded. */
  totalVoided: bigint;
  snapshotTimestamp: bigint;
  updatedAtBlock: bigint;
}

export interface DomainDepositPosition {
  poolId: number;
  asset: `0x${string}`;
  bank: `0x${string}`;
  vault: `0x${string}`;
  depositId: bigint;
  owner: `0x${string}`;
  assets: bigint;
  withdrawAfter: bigint;
  /** Protocol precision: 1e12 = 100%. */
  maxPercent: bigint;
  maxAssets: bigint;
  status: LPStatus;
  snapshotTimestamp: bigint;
  updatedAtBlock: bigint;
}

/** Enumeration indexes are meaningful only at this authenticated owner/block snapshot. */
export interface DepositCursor {
  chainId: number;
  poolId: number;
  vault: `0x${string}`;
  owner: `0x${string}`;
  blockNumber: bigint;
  blockHash: `0x${string}`;
  nextIndex: bigint;
  nftCount: bigint;
}

export interface DomainDepositPage {
  items: DomainDepositPosition[];
  /** ERC721 balanceOf: number of NFTs, not an asset value. */
  nftCount: bigint;
  nextCursor?: DepositCursor;
  complete: boolean;
  snapshotTimestamp: bigint;
  updatedAtBlock: bigint;
}

export interface DomainDepositWithdrawalQuote {
  position: DomainDepositPosition;
  percent: bigint;
  assets: bigint;
  executable: boolean;
  closeOnly: boolean;
  /** Includes percentage/rounding rejection; ownership is checked again before writing. */
  reason?: LPStatus | "invalidPercent" | "zeroWithdrawal" | "insufficientFreeCapital";
}

export interface DomainXPBuckets {
  payee: `0x${string}`;
  accrued: bigint;
  locked: bigint;
  holdback: bigint;
  holdbackReleasable: bigint;
}

/** Referral rates in bps of the house edge; `holdbackBps` is the part of a referrer's reward that vests. */
export interface DomainReferralRates {
  playerBps: number;
  referrerBps: number;
  secondReferrerBps: number;
  holdbackBps: number;
}

export interface DomainRewardRules {
  /** What a referred player has to bet before rewards from their bets are no longer locked. */
  unlockTurnover: bigint;
  vestingSeconds: bigint;
}

export interface DomainLockedReward {
  player: `0x${string}`;
  locked: bigint;
  turnover: bigint;
}
