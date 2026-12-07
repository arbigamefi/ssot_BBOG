import type { Address } from "viem";
import { ERC20_ABI } from "../abis/erc20";
import type { DomainError } from "../domain";
import type { SdkContext } from "./context";
import { toDomainError } from "./errors";

const CONFIRMATION_ATTEMPTS = 6;
export const CONFIRMATION_DELAY_MS = 500;

interface Allowance {
  token: Address;
  owner: Address;
  spender: Address;
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * approve() sets an allowance rather than adding to it, so the exact amount is asked for.
 * A token that demands approve(0) first (as USDT does) would need its own rule here.
 */
export function planExactApproval(params: { allowance: bigint; required: bigint }): {
  needsApproval: boolean;
  approveAmount?: bigint;
} {
  const { allowance, required } = params;
  if (allowance >= required) return { needsApproval: false };
  return { needsApproval: true, approveAmount: required };
}

export function readAllowance(
  { read }: SdkContext,
  { token, owner, spender }: Allowance,
  blockNumber?: bigint
) {
  return read<bigint>({
    address: token,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [owner, spender],
    blockNumber
  });
}

/** An approval is mined: waits until the RPC shows it. Only reads are retried, never the approval. */
export async function waitForAllowance(
  context: SdkContext,
  allowance: Allowance,
  required: bigint
): Promise<{ ok: boolean; observed: bigint }> {
  let observed = 0n;
  for (let attempt = 0; attempt < CONFIRMATION_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await sleep(CONFIRMATION_DELAY_MS);
    try {
      observed = await readAllowance(context, allowance);
      if (observed >= required) return { ok: true, observed };
    } catch (error) {
      if (toDomainError(error).code !== "RPC_ERROR") break;
    }
  }
  return { ok: false, observed };
}

export function allowanceNotConfirmed(params: {
  action: string;
  required: bigint;
  observed: bigint;
  spender: Address;
}): DomainError {
  return {
    code: "ALLOWANCE_NOT_CONFIRMED",
    message: `Token approval was mined, but the allowance is not visible to ${params.action} yet. Retry in a few seconds.`,
    severity: "warning",
    retryable: true,
    details: {
      required: params.required.toString(),
      observed: params.observed.toString(),
      spender: params.spender
    }
  };
}
