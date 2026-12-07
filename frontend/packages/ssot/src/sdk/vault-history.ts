import { getAbiItem, type AbiEvent, type Address } from "viem";
import { decodeVaultProviderEvent } from "@ssot/bet-index/vault-ledger";
import { getContractAbis } from "../abis/index.mjs";
import type { Pool, SdkContext } from "./context";
import { verifyVaultBinding } from "./vault-deposits";
import type { SSOTLiquidityVaultAPI, VaultProviderLedgerEntry } from "./types";

const { LiquidityVaultAbi } = getContractAbis();

// Blocks per eth_getLogs, first and last included: Base's public RPC takes 201 (HTTP 413 above).
const CHUNK_BLOCKS = 200n;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const VAULT_EVENTS = ["DepositAdded", "DepositWithdrawn", "Transfer"].map(
  (name) => getAbiItem({ abi: LiquidityVaultAbi, name }) as AbiEvent
);

type HistoryOptions = Parameters<SSOTLiquidityVaultAPI["getProviderLedger"]>[2];

/** A provider's deposits, withdrawals and transfers, newest first, from the Vault's logs. */
export async function readProviderLedger(
  { publicClient, release }: SdkContext,
  pool: Pool,
  owner: Address,
  opts: HistoryOptions
): Promise<VaultProviderLedgerEntry[]> {
  const provider = owner.toLowerCase();
  const latest =
    opts.endBlock != null
      ? BigInt(opts.endBlock)
      : await publicClient.getBlockNumber({ cacheTime: 0 });
  const oldest = BigInt(opts.startBlock);
  const limit = opts.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT || oldest < 0n || latest < oldest)
    throw new RangeError("Invalid Vault history range or limit.");
  await verifyVaultBinding(publicClient, pool, latest);

  const cursor =
    opts.beforeBlock == null
      ? undefined
      : { block: BigInt(opts.beforeBlock), logIndex: opts.beforeLogIndex ?? 0 };
  const entries: VaultProviderLedgerEntry[] = [];
  let toBlock = cursor && cursor.block < latest ? cursor.block : latest;
  while (toBlock >= oldest && entries.length < limit) {
    const fromBlock = toBlock - oldest >= CHUNK_BLOCKS ? toBlock + 1n - CHUNK_BLOCKS : oldest;
    const logs = await publicClient.getLogs({
      address: pool.vault,
      events: VAULT_EVENTS,
      fromBlock,
      toBlock
    });
    for (const log of logs) {
      if (!log.transactionHash || log.blockNumber == null || log.logIndex == null || log.removed)
        continue;
      if (
        cursor &&
        (log.blockNumber > cursor.block ||
          (log.blockNumber === cursor.block && log.logIndex >= cursor.logIndex))
      )
        continue;
      const row = decodeVaultProviderEvent(
        pool.vault,
        log.eventName!,
        log.args as Record<string, unknown>
      );
      if (!row) continue;
      const concerns =
        row.owner === provider ||
        (row.action === "transfer" && row.receiver === provider) ||
        (row.action === "deposit" && row.caller === provider);
      if (!concerns) continue;
      entries.push({
        id: `${release.chainId}:${log.transactionHash}:${log.logIndex}`,
        action: row.action,
        depositId: row.depositId,
        txHash: log.transactionHash,
        blockNumber: Number(log.blockNumber),
        logIndex: log.logIndex,
        ...(row.action === "transfer"
          ? { from: row.owner, to: row.receiver }
          : {
              owner: row.owner,
              assets: row.assets,
              percent: row.percent,
              withdrawAfter: row.withdrawAfter,
              ...(row.action === "deposit" ? { payer: row.caller } : {})
            })
      });
    }
    if (fromBlock === oldest) break;
    toBlock = fromBlock - 1n;
  }

  const newest = entries
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex)
    .slice(0, limit);
  return Promise.all(
    newest.map(async (entry) => {
      const block = await publicClient.getBlock({ blockNumber: BigInt(entry.blockNumber) });
      return { ...entry, timestamp: Number(block.timestamp) * 1000 };
    })
  );
}
