import { GOVERNANCE_TIMELOCK_CURSOR_SOURCE } from "@ssot/bet-index";
import { getAddress } from "viem";
import type { KeeperContext } from "./context.js";
import { createFinalizedScan } from "./finalized-scan.js";
import { fetchGovernanceTimelockEvents, verifyGovernanceTimelock } from "./governance.js";
import type { GovernanceHealth } from "./health.js";

/** PoolRegistry, GameHub and Bank governance are reread this often while indexing. */
const REVERIFY_MS = 3_600_000;

/**
 * Indexes the release GovernanceTimelock through finalized blocks from the release origin, so LPs can
 * read queued admissions during the delay. PoolRegistry, GameHub and every release Bank must report it
 * as their governance; that is rechecked every REVERIFY_MS.
 */
export function createGovernanceScan(ctx: KeeperContext) {
  const { config, logger, publicClient, store } = ctx;
  let verified: { at: number; scan: ReturnType<typeof createFinalizedScan> } | undefined;

  return async function scanGovernance(): Promise<GovernanceHealth | undefined> {
    const { governanceTimelock, poolRegistry } = config;
    if (!store || !poolRegistry || !governanceTimelock) return undefined;
    const timelock = getAddress(governanceTimelock);
    if (!verified || Date.now() - verified.at >= REVERIFY_MS) {
      try {
        await verifyGovernanceTimelock({
          client: publicClient,
          timelock,
          poolRegistry,
          gameHub: config.gameHub,
          banks: config.releaseBanks ?? config.vaultProviderLedgerPools.map((pool) => pool.bank)
        });
      } catch (error) {
        verified = undefined;
        throw error;
      }
      if (verified) verified.at = Date.now();
      else {
        const scan = createFinalizedScan(ctx, GOVERNANCE_TIMELOCK_CURSOR_SOURCE, timelock);
        await scan.resume();
        verified = { at: Date.now(), scan };
        logger.info("casino.keeper.governance_timelock_verified", {
          timelock,
          poolRegistry,
          scannedThrough: scan.scannedThrough.toString()
        });
      }
    }
    const progress = await verified.scan.run(async (range) => {
      await store.writeGovernanceTimelockEvents(
        await fetchGovernanceTimelockEvents({
          client: publicClient,
          chainId: config.chainId,
          timelock,
          range
        })
      );
    });
    return { timelock, ...progress };
  };
}
