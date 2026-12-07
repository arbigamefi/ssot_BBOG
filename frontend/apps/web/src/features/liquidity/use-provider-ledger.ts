"use client";

import * as React from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Address, SSOTSDK, VaultProviderLedgerEntry } from "@ssot/ssot/sdk";

const LEDGER_PAGE_SIZE = 25;
/** The ledger follows finalized blocks, so a faster poll would find nothing more. */
const POLL_MS = 60_000;

type ProviderLedgerApiRow = Omit<
  VaultProviderLedgerEntry,
  "assets" | "depositId" | "percent" | "withdrawAfter"
> & {
  assets?: string;
  depositId: string;
  percent?: string;
  withdrawAfter?: string;
};

type ProviderLedgerApiResponse = {
  rows: ProviderLedgerApiRow[];
  coverage?: { fromBlock: number | null; toBlock: number; complete: boolean };
  page?: {
    limit: number;
    hasMore: boolean;
    nextCursor?: ProviderLedgerCursor;
  };
};

type ProviderLedgerCursor = {
  beforeBlock: number;
  beforeLogIndex: number;
};

/** Later pages read up to the block the first page did. */
type ProviderLedgerPageParam = ProviderLedgerCursor & { endBlock?: number };

type UseProviderLedgerInput = {
  poolId?: number;
  enabled?: boolean;
  sdk?: SSOTSDK;
  /** The newest block to read up to; a later one takes effect at the next read. */
  endBlock?: bigint;
};

function parseOptionalBigInt(value?: string) {
  return value == null ? undefined : BigInt(value);
}

function rowFromApi(row: ProviderLedgerApiRow): VaultProviderLedgerEntry {
  return {
    ...row,
    assets: parseOptionalBigInt(row.assets),
    depositId: BigInt(row.depositId),
    percent: parseOptionalBigInt(row.percent),
    withdrawAfter: parseOptionalBigInt(row.withdrawAfter)
  };
}

export function useProviderLedger({
  enabled = true,
  poolId,
  sdk,
  endBlock
}: UseProviderLedgerInput) {
  const query = useInfiniteQuery({
    queryKey: [
      "ssot",
      "liquidity",
      "providerLedger",
      sdk?.release?.chainId,
      sdk?.release?.releaseDigest,
      sdk?.release?.pools.find((pool) => pool.poolId === poolId)?.vault.toLowerCase(),
      poolId,
      sdk?.account
    ],
    initialPageParam: undefined as ProviderLedgerPageParam | undefined,
    enabled: Boolean(enabled && sdk?.account && poolId && endBlock != null),
    queryFn: async ({ pageParam }): Promise<ProviderLedgerApiResponse> => {
      if (!sdk?.account || !poolId) return { rows: [] };
      const params = new URLSearchParams({
        chainId: String(sdk.release.chainId),
        limit: String(LEDGER_PAGE_SIZE),
        owner: sdk.account as Address,
        poolId: String(poolId)
      });
      const vault = sdk.release.pools.find((pool) => pool.poolId === poolId)?.vault;
      if (vault) params.set("vault", vault);
      const until = pageParam?.endBlock ?? endBlock;
      if (until != null) params.set("endBlock", until.toString());
      if (pageParam) {
        params.set("beforeBlock", String(pageParam.beforeBlock));
        params.set("beforeLogIndex", String(pageParam.beforeLogIndex));
      }
      const response = await fetch(`/api/earn/provider-ledger?${params.toString()}`, {
        headers: { accept: "application/json" }
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? "Failed to load provider ledger.");
      }
      return (await response.json()) as ProviderLedgerApiResponse;
    },
    getNextPageParam: ({ page, coverage }): ProviderLedgerPageParam | undefined =>
      page?.hasMore && page.nextCursor
        ? { ...page.nextCursor, endBlock: coverage?.toBlock }
        : undefined,
    refetchInterval: POLL_MS
  });

  const pages = query.data?.pages;
  const entries = React.useMemo(
    () => pages?.flatMap((page) => page.rows.map(rowFromApi)) ?? [],
    [pages]
  );

  return {
    ...query,
    entries,
    coverageComplete:
      !query.error && pages?.at(-1)?.coverage?.complete === true && query.hasNextPage === false
  };
}
