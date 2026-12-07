import * as React from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TxJournalRow } from "@ssot/ssot/indexer";

const data = vi.hoisted(() => ({ rows: [] as TxJournalRow[] }));
vi.mock("../../ssot/release/ReleaseProvider", () => ({ useRelease: () => ({ chainId: 84532 }) }));
vi.mock("../../ssot/runtime", () => ({
  useSSOTRuntime: () => ({
    db: {
      txJournal: {
        where: () => ({
          aboveOrEqual: (time: number) => ({
            toArray: async () => data.rows.filter((row) => row.createdAt >= time)
          })
        })
      }
    }
  })
}));

import { useTxConfirming } from "./useTxConfirming";

const row = (overrides: Partial<TxJournalRow>) =>
  ({
    chainId: 84532,
    action: "DEPOSIT",
    status: "submitted",
    createdAt: 1_000,
    ...overrides
  }) as TxJournalRow;

let client: QueryClient;
function confirming(startedAt: number | undefined) {
  return renderHook(() => useTxConfirming(["APPROVE_DEPOSIT", "DEPOSIT"], startedAt), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
  }).result;
}
/** The query has answered; its answer is in `result`. */
const read = () =>
  waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.status).toBe("success"));

describe("useTxConfirming", () => {
  beforeEach(() => {
    data.rows = [];
    client = new QueryClient();
  });
  afterEach(() => {
    cleanup();
    client.clear();
  });

  it("is true while a sent transaction of the flow waits for a block", async () => {
    data.rows = [row({ action: "APPROVE_DEPOSIT", status: "mined" }), row({})];
    const result = confirming(1_000);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it.each([
    ["an earlier attempt", row({ createdAt: 999 })],
    ["another action", row({ action: "WITHDRAW" })],
    ["another chain", row({ chainId: 8453 })],
    ["a transaction already in a block", row({ status: "mined" })]
  ])("ignores %s", async (_name, entry) => {
    data.rows = [entry];
    const result = confirming(1_000);
    await read();
    expect(result.current).toBe(false);
  });

  it("is false when nothing is being sent", () => {
    data.rows = [row({})];
    expect(confirming(undefined).current).toBe(false);
  });
});
