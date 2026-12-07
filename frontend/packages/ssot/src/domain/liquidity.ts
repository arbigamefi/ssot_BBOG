import type { DomainDepositPosition, DomainDepositWithdrawalQuote } from "./bank";

/** LiquidityVault protocol constants. Dependency-free so client bundles can import them without the SDK. */
/** Azuro percentage precision used by `withdrawDeposit`: 1e12 is 100%. */
export const NFT_WITHDRAWAL_ONE = 1_000_000_000_000n;
/** Wrapper bound on gross capital G = L + P (ADR-0034, numerical admission). */
export const MAX_TREE_CAPITAL = (1n << 108n) - 1n;

/** What withdrawing `percent` of a deposit pays, or why it cannot be paid, as the deposit was last read. */
export function quoteNftWithdrawal(
  position: DomainDepositPosition,
  percent: bigint
): DomainDepositWithdrawalQuote {
  const validPercent = percent > 0n && percent <= NFT_WITHDRAWAL_ONE;
  const assets = validPercent ? (position.assets * percent) / NFT_WITHDRAWAL_ONE : 0n;
  const closeOnly = validPercent && percent === NFT_WITHDRAWAL_ONE && position.assets === 0n;
  const reason = !validPercent
    ? "invalidPercent"
    : position.status !== "ready"
      ? position.status
      : assets === 0n && !closeOnly
        ? "zeroWithdrawal"
        : percent > position.maxPercent
          ? "insufficientFreeCapital"
          : undefined;
  return {
    position,
    percent,
    assets,
    executable: reason === undefined,
    closeOnly,
    ...(reason ? { reason } : {})
  };
}
