import { getAppChain } from "./chain-registry";

/** Website availability only. Contract pause state is a separate control. */
export function isCasinoRiskInEnabledForChain(chainId: number) {
  const chain = getAppChain(chainId);
  if (!chain) return false;
  return process.env.NEXT_PUBLIC_CASINO_RISK_IN_ENABLED === "true";
}

/** Website switch for LP deposits. Mature NFT withdrawals and debt claims use contract rules. */
export function isLpDepositEnabledForChain(chainId: number) {
  const chain = getAppChain(chainId);
  if (!chain) return false;
  return process.env.NEXT_PUBLIC_LP_DEPOSITS_ENABLED === "true";
}

export type CasinoAccess = "preview" | "lp" | "testnet" | "live";

const BASE_MAINNET = 8453;

/**
 * What the website offers on a chain. Until betting opens it is a preview, or "lp" on Base mainnet
 * while the house pool takes deposits. Then it is test play on a test chain or live play.
 */
export function getCasinoAccess(chainId: number): CasinoAccess {
  if (!isCasinoRiskInEnabledForChain(chainId))
    return chainId === BASE_MAINNET && isLpDepositEnabledForChain(chainId) ? "lp" : "preview";
  return getAppChain(chainId)?.environment === "testnet" ? "testnet" : "live";
}

export function isBettingClosed(access: CasinoAccess): access is "preview" | "lp" {
  return access === "preview" || access === "lp";
}
