import type { DomainError, ExecutePlanResult, PlaceBetPlan } from "@ssot/ssot";
import type { Hex } from "@ssot/ssot/sdk";

/** Placing a bet, from the button to its number on chain. */
export type Placing = {
  status:
    | "idle"
    /** Read and simulated, before the wallet opens. */
    | "checking"
    | "signing"
    /** Confirmed by the network, but its bet number is not known yet. */
    | "mined"
    | "placed"
    | "failed";
  plan?: PlaceBetPlan;
  /** Which signature the wallet is asking for. */
  stage?: "approve" | "placeBet";
  /** The bet's transaction, once it was sent. */
  txHash?: Hex;
  betId?: bigint;
  error?: DomainError;
};

export type PlacingEvent =
  | { type: "reset" }
  | { type: "check" }
  | { type: "sign"; plan: PlaceBetPlan }
  | { type: "stage"; stage: "approve" | "placeBet" }
  | { type: "sent"; result: ExecutePlanResult }
  | { type: "fail"; error: DomainError }
  | { type: "lookUp" }
  | { type: "found"; betId: bigint }
  | { type: "notFound"; error: DomainError };

export const IDLE: Placing = { status: "idle" };

/** The SDK writes "0x0" for a transaction that was never sent. */
const sentHash = ({ placeBetTx }: ExecutePlanResult) =>
  placeBetTx.txHash && placeBetTx.txHash !== "0x0" ? placeBetTx.txHash : undefined;

export function reducePlacing(state: Placing, event: PlacingEvent): Placing {
  switch (event.type) {
    case "reset":
      return IDLE;
    case "check":
      return { status: "checking" };
    case "sign":
      return { status: "signing", plan: event.plan };
    case "stage":
      return { ...state, stage: event.stage };
    case "sent": {
      const { placeBetTx, betId } = event.result;
      const sent = { ...state, txHash: sentHash(event.result) };
      if (!placeBetTx.ok)
        return {
          ...sent,
          status: "failed",
          error: placeBetTx.error ?? {
            code: "TX_FAILED",
            message: "The transaction failed",
            severity: "error"
          }
        };
      return betId === undefined
        ? { ...sent, status: "mined" }
        : { ...sent, status: "placed", betId };
    }
    case "fail":
      return { ...state, status: "failed", error: event.error };
    case "lookUp":
      return { ...state, status: "mined", error: undefined };
    case "found":
      return { ...state, status: "placed", betId: event.betId };
    case "notFound":
      // Only a confirmed revert makes it safe to place the bet again.
      return {
        ...state,
        status: event.error.code === "TX_REVERTED" ? "failed" : "mined",
        error: event.error
      };
  }
}
