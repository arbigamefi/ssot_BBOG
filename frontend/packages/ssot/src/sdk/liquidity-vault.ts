import { getAddress, zeroAddress, type Address } from "viem";
import { ERC20_ABI } from "../abis/erc20";
import { getContractAbis } from "../abis/index.mjs";
import type { DomainBankSnapshot } from "../domain";
import { quoteNftWithdrawal } from "../domain/liquidity";
import {
  allowanceNotConfirmed,
  planExactApproval,
  readAllowance,
  waitForAllowance
} from "./approval";
import { notSent, type Pool, type SdkContext } from "./context";
import { toDomainError } from "./errors";
import {
  MAX_TREE_CAPITAL,
  readDepositPosition,
  readDepositsPage,
  verifyVaultBinding
} from "./vault-deposits";
import { readProviderLedger } from "./vault-history";
import type { SSOTBankAPI, SSOTLiquidityVaultAPI, TxResult } from "./types";

const { LiquidityVaultAbi } = getContractAbis();

export function createLiquidityVaultApi(
  context: SdkContext,
  bank: SSOTBankAPI
): SSOTLiquidityVaultAPI {
  const { publicClient, release, requirePool } = context;

  const vault: SSOTLiquidityVaultAPI = {
    async getDeposit(poolId, depositId, opts) {
      const pool = requirePool(poolId);
      const blockNumber = await context.block(opts);
      const block = await publicClient.getBlock({ blockNumber });
      await verifyVaultBinding(publicClient, pool, blockNumber);
      return readDepositPosition(publicClient, pool, depositId, blockNumber, block.timestamp);
    },

    getDeposits: async (poolId, owner, opts) =>
      readDepositsPage(publicClient, requirePool(poolId), owner, release.chainId, opts),

    quoteWithdrawal: async (poolId, depositId, percent, opts) =>
      quoteNftWithdrawal(await vault.getDeposit(poolId, depositId, opts), percent),

    async getAllowance(poolId, owner) {
      const pool = requirePool(poolId);
      return readAllowance(context, { token: pool.asset, owner, spender: pool.vault });
    },

    async addDeposit(poolId, assets, owner) {
      const signer = context.wallet();
      if ("error" in signer) return notSent(signer.error);
      // LPs deposit while the pool is registered but not yet active (ADR-0037 §9 D1): the Vault
      // checks only the Bank pause and its own status, never PoolRegistry activity.
      const pool = context.pool(poolId);
      if ("error" in pool) return notSent(pool.error);
      try {
        const recipient = getAddress(owner ?? signer.account);
        if (assets <= 0n) throw new Error("Deposit assets must be positive.");
        if ([zeroAddress, pool.bank, pool.vault].includes(recipient))
          throw new Error("Invalid deposit owner.");

        const snapshot = await bank.getSnapshot(poolId);
        // The Vault refuses deposits while the Bank is paused; withdrawals stay open (ADR-0037 §4).
        if (snapshot.riskInPaused)
          return notSent({
            code: "DEPOSITS_PAUSED",
            message: "LP deposits are paused for this pool. Withdrawals stay open.",
            severity: "warning"
          });
        requireDepositRoom(snapshot, assets);

        const refused = await approveDeposit(context, pool, signer.account, assets);
        if (refused) return refused;
        return await context.write({
          action: "DEPOSIT",
          address: pool.vault,
          abi: LiquidityVaultAbi,
          functionName: "addDepositFor",
          args: [recipient, assets]
        });
      } catch (error) {
        return notSent(toDomainError(error));
      }
    },

    async withdrawDeposit(poolId, depositId, percent) {
      const signer = context.wallet();
      if ("error" in signer) return notSent(signer.error);
      try {
        const quote = await vault.quoteWithdrawal(poolId, depositId, percent);
        if (getAddress(signer.account) !== quote.position.owner)
          throw new Error("Only the current NFT owner may withdraw.");
        if (!quote.executable)
          return notSent({
            code: "NFT_WITHDRAWAL_UNAVAILABLE",
            message: `NFT withdrawal unavailable: ${quote.reason}.`,
            severity: "warning",
            details: { reason: quote.reason }
          });
        return await context.write({
          action: "WITHDRAW",
          address: quote.position.vault,
          abi: LiquidityVaultAbi,
          functionName: "withdrawDeposit",
          args: [depositId, percent]
        });
      } catch (error) {
        return notSent(toDomainError(error));
      }
    },

    getProviderLedger: async (poolId, owner, opts) =>
      readProviderLedger(context, requirePool(poolId), owner, opts)
  };
  return vault;
}

function requireDepositRoom(snapshot: DomainBankSnapshot, assets: bigint) {
  if (snapshot.lpStatus !== "ready" || !snapshot.accountingValid)
    throw new Error(`LP deposits unavailable: ${snapshot.lpStatus}.`);
  if (snapshot.G + assets > MAX_TREE_CAPITAL)
    throw new Error("Deposit exceeds the admitted capital bound.");
}

/** Lets the Vault take the deposit; a result only when it may not go on. */
async function approveDeposit(
  context: SdkContext,
  pool: Pool,
  owner: Address,
  assets: bigint
): Promise<TxResult | undefined> {
  const target = { token: pool.asset, owner, spender: pool.vault };
  const { needsApproval, approveAmount } = planExactApproval({
    allowance: await readAllowance(context, target),
    required: assets
  });
  if (!needsApproval) return undefined;
  const approved = await context.write({
    action: "APPROVE_DEPOSIT",
    address: pool.asset,
    abi: ERC20_ABI,
    functionName: "approve",
    args: [pool.vault, approveAmount!]
  });
  if (!approved.ok) return approved;
  const confirmed = await waitForAllowance(context, target, assets);
  if (confirmed.ok) return undefined;
  return {
    txHash: approved.txHash,
    ok: false,
    error: allowanceNotConfirmed({
      action: "the LiquidityVault",
      required: assets,
      observed: confirmed.observed,
      spender: pool.vault
    })
  };
}
