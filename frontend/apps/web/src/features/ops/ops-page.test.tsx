import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../i18n/locales/en/common.json";

const state = vi.hoisted(() => ({ release: undefined as any }));

vi.mock("../../app-shell/casino-access", () => ({ getCasinoAccess: () => "testnet" }));
vi.mock("../../ssot/release/ReleaseProvider", () => ({
  useRelease: () => ({ chainId: 84532, release: state.release })
}));

import { createCurrentRelease } from "../../test/current-release";
import { OpsPage } from "./ops-page";

const KEEPER = "0x39530000000000000000000000000000000000aA";
const iso = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();

const report = (change: object = {}) => ({
  schemaVersion: 1,
  status: "running",
  role: "primary",
  chainId: 84532,
  gameHub: state.release.gameHub,
  vrfHub: state.release.vrfHub,
  keeper: KEEPER,
  startedAt: iso(3_600),
  updatedAt: iso(4),
  queueDepth: 2,
  lastScannedBlock: "68530000",
  lastFinalizeFailureAt: iso(60),
  lastFinalizeFailure: { betId: "7", reason: "execution reverted: 0xdead", retryable: true },
  pools: [
    {
      bank: state.release.pools[0].bank,
      vault: state.release.pools[0].vault,
      L: "2500000000",
      bankCash: "1000000",
      R: "0",
      openHolds: "3",
      maxOpenHolds: "64",
      paused: false,
      accountingValid: true
    }
  ],
  governance: { scannedThrough: "68529990", finalizedBlock: "68530000" },
  ...change
});
const healthz = { checks: { betIndex: { status: "ok" }, release: { status: "ok" } } };
const operation = (index: number) => ({
  operationId: `0x${String(index).padStart(64, "0")}`,
  index: 0,
  state: "executed",
  readyAt: 1_790_000_000 + index,
  scheduledAt: 1_790_000_000_000 + index,
  scheduledTxHash: `0x${"0a".repeat(32)}`,
  executedTxHash: `0x${"0b".repeat(32)}`,
  value: "0",
  call: {
    target: "0x0000000000000000000000000000000000000002",
    contract: { name: "Bank", poolId: 1 },
    selector: "0x12345678",
    function: {
      name: "setRiskInPaused",
      signature: "setRiskInPaused(bool)",
      args: [{ name: "paused_", type: "bool", value: false }]
    }
  }
});
const record = (count: number, change: object = {}) => ({
  schemaVersion: 1,
  chainId: 84532,
  generatedAt: Date.now(),
  source: "postgres",
  timelock: "0x00000000000000000000000000000000000000aa",
  coverage: { indexedThroughBlock: 100, indexedThroughAt: Date.now(), stale: false },
  operations: Array.from({ length: count }, (_, index) => operation(index)),
  voidWindows: [],
  disabledGames: [],
  ...change
});

const answers: Record<"keeper" | "health" | "governance", () => unknown> = {
  keeper: () => report(),
  health: () => healthz,
  governance: () => record(0)
};
const fetchMock = vi.fn(async (url: string) => {
  const key = url.startsWith("/ops/")
    ? "keeper"
    : url.startsWith("/api/healthz")
      ? "health"
      : "governance";
  const body = answers[key]();
  return body === undefined
    ? new Response("upstream https://rpc.example/secret", { status: 500 })
    : new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        messages={en}
        timeZone="UTC"
        onError={(error) => {
          throw error;
        }}
      >
        <OpsPage />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const verdict = () => screen.getByTestId("ops-verdict");
const changes = () => screen.getAllByText("Executed");

describe("OpsPage", () => {
  beforeEach(() => {
    state.release = createCurrentRelease(84532);
    answers.keeper = () => report();
    answers.health = () => healthz;
    answers.governance = () => record(0);
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("says that nothing needs attention, and prints the keeper's report", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await waitFor(() => expect(verdict()).toHaveTextContent("Nothing needs attention."));
    expect(verdict()).toHaveAttribute("role", "status");
    const slip = within(screen.getByTestId("ops-slip"));
    expect(slip.getByText("Running")).toBeVisible();
    expect(slip.getByText("68,530,000")).toBeVisible();
    expect(screen.getByText(/^2,500(\.00)? USDC$/)).toBeVisible();
    expect(screen.getByText("3 of 64")).toBeVisible();
    expect(screen.getByText("10 blocks behind")).toBeVisible();
    expect(screen.getByRole("link", { name: "Bet #7" })).toHaveAttribute(
      "href",
      expect.stringContaining("/casino/receipt/84532/7")
    );
    // A failure's own words are the chain's, not the product's.
    expect(document.body).not.toHaveTextContent("reverted");
  });

  it("lists what needs attention, in words", async () => {
    answers.keeper = () => report({ status: "degraded", degradedBy: ["finalize"] });
    answers.governance = () => undefined;
    renderPage();
    await waitFor(() => expect(verdict()).toHaveTextContent("2 things need attention."));
    expect(verdict()).toHaveAttribute("role", "alert");
    expect(verdict()).toHaveTextContent("The keeper couldn’t settle a bet.");
    expect(verdict()).toHaveTextContent("Governance changes couldn’t be read.");
    expect(document.body).not.toHaveTextContent("rpc.example");
  });

  it("prints no report it could not read, and reads again when asked", async () => {
    answers.keeper = () => undefined;
    renderPage();
    await waitFor(() =>
      expect(verdict()).toHaveTextContent("The keeper’s report couldn’t be read.")
    );
    expect(within(screen.getByTestId("ops-slip")).getByText("No report")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "House pools" })).toBeNull();

    answers.keeper = () => report();
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    await waitFor(() => expect(verdict()).toHaveTextContent("Nothing needs attention."));
    expect(screen.getByRole("heading", { name: "House pools" })).toBeVisible();
  });

  it("prints the five newest governance changes, then all of them", async () => {
    answers.governance = () => record(7);
    renderPage();
    const all = await screen.findByRole("button", { name: "Show all 7 changes" });
    expect(changes()).toHaveLength(5);
    fireEvent.click(all);
    expect(changes()).toHaveLength(7);
    expect(all).not.toBeInTheDocument();
    expect(screen.getByText("No game has been disabled.")).toBeVisible();
  });
});
