import { BaseError, ContractFunctionRevertedError, type Address } from "viem";
import { BANK_KEEPER_ABI } from "./abi.js";
import { UnknownBlockGrace } from "./block-grace.js";
import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import { finalizedStallMs } from "./finalized-scan.js";
import { createGovernanceScan } from "./governance-scan.js";
import type { PayableHealth } from "./health.js";
import { createPayableClaimer, type PayableClaim } from "./payables.js";
import { createPayableStateFile } from "./payables-state.js";
import { readPoolHealth } from "./pools.js";
import type { Recovery } from "./recovery.js";

const MAX_INTERVAL_MS = 60_000;

/** About once a minute: the history scan, pool health, owed payouts and the governance queue. */
export function createUpkeep(ctx: KeeperContext, recovery: Recovery) {
  const { config, health, logger, publicClient, queue } = ctx;
  const pools = [
    ...new Map(
      config.vaultProviderLedgerPools.map((pool) => [pool.bank.toLowerCase(), pool])
    ).values()
  ];
  const claimers = pools.map(({ bank }) => createBankClaimer(ctx, bank));
  const claimPayable = createPayableClaim(ctx);
  const scanGovernance = createGovernanceScan(ctx);
  // Pool and governance reads pinned to a block number may reach a node without that block.
  const grace = new UnknownBlockGrace();
  let running = false;
  let nextRunAt = 0;

  async function recoverHistory() {
    try {
      await recovery.scanHistory();
    } catch (error) {
      const description = describeError(error);
      logger.error("casino.keeper.lifecycle_recovery_failed", { error: description });
      await health.recordError(description, queue.size, "recovery");
    }
  }

  async function indexGovernance() {
    try {
      const progress = await scanGovernance();
      grace.succeed("governance");
      if (progress) await health.recordGovernanceScan(progress, queue.size);
    } catch (error) {
      const description = describeError(error);
      if (grace.report("governance", error)) {
        logger.error("casino.keeper.governance_scan_failed", { error: description });
        await health.recordError(description, queue.size, "governance");
      } else logger.warn("casino.keeper.governance_scan_transient", { error: description });
    }
  }

  return {
    async run() {
      if (ctx.stopped || running || Date.now() < nextRunAt) return;
      running = true;
      nextRunAt = Date.now() + Math.min(config.pollIntervalMs || MAX_INTERVAL_MS, MAX_INTERVAL_MS);
      try {
        await recoverHistory();
        const states = await Promise.all(
          pools.map((pool) => readPoolHealth(pool, publicClient, grace))
        );
        await health.recordPools(states, queue.size);
        const payables: PayableHealth[] = [];
        for (const claimer of claimers)
          payables.push(await claimer.run(publicClient, claimPayable));
        await health.recordPayables(payables, queue.size);
        await indexGovernance();
      } catch (error) {
        await health.recordError(describeError(error), queue.size, "pools");
      } finally {
        running = false;
      }
    }
  };
}

function createBankClaimer({ config, logger }: KeeperContext, bank: Address) {
  const origin = config.casinoRecoveryStartBlock;
  return createPayableClaimer({
    bank,
    origin,
    chunkSize: config.scanChunkBlocks,
    maxChunks: config.scanMaxChunksPerPass,
    logger,
    finalizedStallMs: finalizedStallMs(config),
    state:
      config.stateDir && origin != null
        ? createPayableStateFile({
            stateDir: config.stateDir,
            chainId: config.chainId,
            bank,
            origin,
            logger
          })
        : undefined
  });
}

/** claimPlayerPayable pays only the player, so the keeper needs no authority to complete a deferred payout. */
function createPayableClaim(ctx: KeeperContext): PayableClaim {
  const { account, chain, config, contracts, logger, publicClient, walletClient } = ctx;

  /** The Bank's asset refused the transfer, for example to a blocked address: the debt remains. */
  function isRefusedTransfer(error: unknown, bank: Address) {
    const reverted =
      error instanceof BaseError
        ? error.walk((cause) => cause instanceof ContractFunctionRevertedError)
        : undefined;
    if (!(reverted instanceof ContractFunctionRevertedError)) return false;
    const token = reverted.data?.args?.[0];
    const pool = config.vaultProviderLedgerPools.find(
      (item) => item.bank.toLowerCase() === bank.toLowerCase()
    );
    return (
      reverted.data?.errorName === "SafeERC20FailedOperation" &&
      typeof token === "string" &&
      token.toLowerCase() === pool?.asset.toLowerCase()
    );
  }

  return (bank, player) =>
    ctx.withWriteLock(async () => {
      if (ctx.stopped) throw new Error("Keeper stopped before a payable claim");
      const request = {
        address: bank,
        abi: BANK_KEEPER_ABI,
        functionName: "claimPlayerPayable",
        args: [player]
      } as const;
      try {
        await publicClient.simulateContract({ ...request, account: account.address });
      } catch (error) {
        if (!isRefusedTransfer(error, bank)) throw error;
        return { status: "refused", reason: describeError(error) };
      }
      const txHash = await walletClient.writeContract({ ...request, account, chain });
      const { blockNumber, status } = await contracts.waitForReceipt(txHash);
      logger.info("casino.keeper.player_payable_claimed", { bank, player, txHash, status });
      return { blockNumber, status, txHash };
    });
}
