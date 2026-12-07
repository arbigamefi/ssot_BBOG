import type { KeeperContext } from "./context.js";
import { describeError } from "./errors.js";
import { createFinalizedScan } from "./finalized-scan.js";
import type { FinalizedScanHealth } from "./health.js";
import { fetchVaultProviderLedgerRows } from "./vault-provider-ledger.js";

const CURSOR_SOURCE = "vault-provider-ledger-finalized";

/** Indexes every Vault's deposits, withdrawals and NFT transfers through finalized blocks. */
export function createLedgerScan(ctx: KeeperContext) {
  const { config, health, logger, publicClient, queue, store } = ctx;
  const scan = createFinalizedScan(ctx, CURSOR_SOURCE, config.gameHub);
  const enabled =
    config.vaultProviderLedgerPools.length > 0 && config.vaultProviderLedgerScanIntervalMs > 0;
  let running = false;

  async function scanLedger(): Promise<FinalizedScanHealth | undefined> {
    if (!store || !enabled) return undefined;
    const { caughtUp: _, ...progress } = await scan.run(async (range) => {
      const rowsByPool = await fetchVaultProviderLedgerRows({
        chainId: config.chainId,
        pools: config.vaultProviderLedgerPools,
        publicClient,
        range
      });
      for (const { pool, rows } of rowsByPool)
        await store.replaceVaultProviderLedgerRange({
          chainId: config.chainId,
          vault: pool.vault,
          ...range,
          rows
        });
    });
    return progress;
  }

  return {
    enabled,

    async resume() {
      const origin = scan.scannedThrough;
      if (await scan.resume())
        logger.info("casino.keeper.vault_provider_ledger_cursor_resumed", {
          configuredStartBlock: origin.toString(),
          cursorBlock: scan.scannedThrough.toString()
        });
    },

    async run() {
      if (ctx.stopped || running) return;
      running = true;
      try {
        ctx.writeHealth(health.recordLedgerScan(queue.size, await scanLedger()));
      } catch (error) {
        const description = describeError(error);
        logger.error("casino.keeper.vault_provider_ledger_scan_failed", { error: description });
        ctx.writeHealth(health.recordError(description, queue.size, "ledger"));
      } finally {
        running = false;
      }
    }
  };
}
