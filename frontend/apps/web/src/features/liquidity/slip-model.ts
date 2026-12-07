import { NFT_WITHDRAWAL_ONE, type LPStatus } from "@ssot/ssot/domain";

import { parseDecimalToUnits } from "../betting/model/units";

/** Why the slip cannot deposit, most fundamental first. */
export type DepositBlock =
  | { kind: "unsupported" | "readOnly" | "closed" | "unavailable" | "paused" }
  | { kind: "status"; status: Exclude<LPStatus, "ready"> }
  | { kind: "network" | "connect" | "amount" | "balance" };

/** A percentage with the Vault's precision (1e12 = 100%), or undefined when it is not one. */
export function parseWithdrawalPercent(input: string): bigint | undefined {
  try {
    const percent = parseDecimalToUnits(input, 10);
    return percent > 0n && percent <= NFT_WITHDRAWAL_ONE ? percent : undefined;
  } catch {
    return undefined;
  }
}

/** An asset amount in base units: null when it is malformed or not above zero. */
export function parseDepositAmount(input: string, decimals: number): bigint | null | undefined {
  if (input.trim() === "") return undefined;
  try {
    const assets = parseDecimalToUnits(input, decimals);
    return assets > 0n ? assets : null;
  } catch {
    return null;
  }
}

/**
 * What stops a deposit right now. The pool's own rules come before the wallet's state, so a reader
 * without a wallet still sees that the pool is paused. `undefined` means only the amount is missing
 * or nothing is.
 */
export function depositBlock(input: {
  supported: boolean;
  readOnly: boolean;
  depositsEnabled: boolean;
  snapshotFailed: boolean;
  snapshot?: { riskInPaused: boolean; lpStatus: LPStatus };
  wrongNetwork: boolean;
  connected: boolean;
  assets: bigint | null | undefined;
  balance?: bigint;
}): DepositBlock | undefined {
  if (!input.supported) return { kind: "unsupported" };
  if (input.readOnly) return { kind: "readOnly" };
  if (!input.depositsEnabled) return { kind: "closed" };
  if (input.snapshotFailed) return { kind: "unavailable" };
  if (input.snapshot?.riskInPaused) return { kind: "paused" };
  if (input.snapshot && input.snapshot.lpStatus !== "ready")
    return { kind: "status", status: input.snapshot.lpStatus };
  if (input.wrongNetwork) return { kind: "network" };
  if (!input.connected) return { kind: "connect" };
  if (input.assets === null) return { kind: "amount" };
  if (input.assets != null && input.balance != null && input.assets > input.balance)
    return { kind: "balance" };
  return undefined;
}
