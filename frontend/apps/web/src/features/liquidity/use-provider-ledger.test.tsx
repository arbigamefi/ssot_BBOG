import * as React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SSOTSDK } from "@ssot/ssot/sdk";
import { afterEach, expect, it, vi } from "vitest";
import { useProviderLedger } from "./use-provider-ledger";

const account = "0x0000000000000000000000000000000000000001";
const sdk = {
  account,
  release: {
    chainId: 84532,
    releaseDigest: "0xabc",
    pools: [{ poolId: 1, bank: account, vault: account }]
  }
} as unknown as SSOTSDK;
const row = (blockNumber: number) => ({
  id: `row-${blockNumber}`,
  action: "withdraw",
  assets: "1000000",
  depositId: "1099511627776",
  owner: account,
  blockNumber,
  logIndex: 0,
  txHash: "0xbb"
});

function serve(answer: (url: URL) => unknown) {
  const urls: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "https://site.example");
      urls.push(url);
      return new Response(JSON.stringify(await answer(url)), { status: 200 });
    })
  );
  return urls;
}

function mount(endBlock: bigint) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook((props) => useProviderLedger({ sdk, poolId: 1, ...props }), {
    initialProps: { endBlock },
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("reads the wallet's entries up to the page's block", async () => {
  const urls = serve(() => ({ rows: [row(99)], page: { limit: 25, hasMore: false } }));
  const { result } = mount(100n);
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.entries).toEqual([
    expect.objectContaining({ assets: 1_000_000n, depositId: 1099511627776n, owner: account })
  ]);
  expect(urls[0]!.searchParams.get("endBlock")).toBe("100");
  expect(urls[0]!.searchParams.get("vault")).toBe(account);
});

it("keeps what it has read when the page moves to a newer block", async () => {
  const urls = serve(() => ({ rows: [row(99)], page: { limit: 25, hasMore: false } }));
  const { result, rerender } = mount(100n);
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  rerender({ endBlock: 108n });
  expect(result.current.isLoading).toBe(false);
  expect(result.current.entries).toHaveLength(1);
  expect(urls).toHaveLength(1);
});

it("reads older entries up to the block the first ones were read at", async () => {
  const urls = serve((url) =>
    url.searchParams.has("beforeBlock")
      ? { rows: [row(50)], page: { limit: 25, hasMore: false } }
      : {
          rows: [row(99)],
          coverage: { fromBlock: null, toBlock: 100, complete: false },
          page: { limit: 25, hasMore: true, nextCursor: { beforeBlock: 99, beforeLogIndex: 0 } }
        }
  );
  const { result, rerender } = mount(100n);
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  rerender({ endBlock: 108n });
  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  expect(urls[1]!.searchParams.get("endBlock")).toBe("100");
});

it.each([true, false])(
  "says whether the history reaches back to the start: %s",
  async (complete) => {
    serve(() => ({
      rows: [],
      coverage: { fromBlock: 0, toBlock: 100, complete },
      page: { limit: 25, hasMore: false }
    }));
    const { result } = mount(100n);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.coverageComplete).toBe(complete);
  }
);
