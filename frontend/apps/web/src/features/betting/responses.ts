import type { BetRow } from "@ssot/bet-index/types";
import type { PlayerPaymentProof } from "@ssot/bet-index/player-payment";

export type BetsResponse = { rows: BetRow[] };

export type AffiliateBetsResponse = BetsResponse & {
  stats: { betCount: number; turnover: string };
};

export type BetReceiptResponse = {
  row: BetRow | null;
  source: "index" | "chain";
  /** Historical terminal-transaction payment evidence, not the player's current aggregate claim balance. */
  payment?: PlayerPaymentProof;
  /**
   * The chain's logs stop short of the bet's state in storage: `row.state` is the stored state and the
   * amounts or transactions that were not found are missing.
   */
  incomplete?: boolean;
  /** The chain was asked and has no such bet. */
  missing?: boolean;
};
