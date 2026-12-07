import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../i18n/locales/en/common.json";
import type { HealthzSnapshot } from "../../server/healthz";

const state = vi.hoisted(() => ({ release: undefined as any }));

vi.mock("../../app-shell/casino-access", () => ({ getCasinoAccess: () => "testnet" }));
vi.mock("../../ssot/release/ReleaseProvider", () => ({
  useRelease: () => ({ chainId: 84532, release: state.release })
}));
vi.mock("../governance/governance-queue", () => ({
  GovernanceQueue: ({ heading }: { heading: "h2" }) =>
    React.createElement(heading, null, "Scheduled governance changes")
}));

import { createCurrentRelease } from "../../test/current-release";
import { ago, StatusPage } from "./status-page";

function snapshot(failing: ReadonlyArray<keyof HealthzSnapshot["checks"]> = []): HealthzSnapshot {
  const check = (key: keyof HealthzSnapshot["checks"]) => ({
    status: failing.includes(key) ? ("degraded" as const) : ("ok" as const),
    message: failing.includes(key) ? `operator text for ${key}` : undefined
  });
  return {
    schemaVersion: 1,
    status: failing.length > 0 ? "degraded" : "ok",
    chainId: 84532,
    generatedAt: "2026-12-07T10:02:03.000Z",
    checks: {
      release: { ...check("release"), name: "Base Sepolia", warnings: [] },
      keeper: {
        ...check("keeper"),
        role: "primary",
        keeperStatus: "running",
        updatedAt: "2026-12-07T10:01:51.000Z",
        ageMs: 12_000,
        queueDepth: 0
      },
      betIndex: {
        ...check("betIndex"),
        source: "postgres",
        rows: 1,
        durableRequired: true,
        durableConfigured: true
      }
    }
  };
}

const fetchMock = vi.fn();
const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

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
        <StatusPage />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const slip = () => within(screen.getByTestId("status-slip"));

describe("StatusPage", () => {
  beforeEach(() => {
    state.release = createCurrentRelease(84532);
    fetchMock.mockReset().mockImplementation(async () => answer(snapshot()));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("says in one sentence that everything works, and prints each check", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "System status" })).toBeVisible();
    expect(slip().getAllByText("Checking")).toHaveLength(3);
    expect(await screen.findByText("Everything checked on Base Sepolia is working.")).toBeVisible();
    expect(slip().getAllByText("Working")).toHaveLength(3);
    expect(slip().getByText("Checked Dec 7, 2026, 10:02:03 AM UTC")).toBeVisible();
    expect(screen.getByText(/reported 12 seconds ago/)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/healthz?chainId=84532", expect.anything());
  });

  it("explains a failing check without the operator's message", async () => {
    fetchMock.mockImplementation(async () => answer(snapshot(["keeper", "betIndex"])));
    const { container } = renderPage();
    expect(await screen.findByText(/Something on Base Sepolia isn’t working/)).toBeVisible();
    expect(slip().getAllByText("Problem")).toHaveLength(2);
    expect(slip().getAllByText("Working")).toHaveLength(1);
    expect(screen.getByText(/isn’t reporting/)).toBeVisible();
    expect(screen.getByText(/may be missing or behind/)).toBeVisible();
    expect(container.textContent).not.toContain("operator text");
  });

  it("says when the check itself failed and runs it again", async () => {
    fetchMock.mockImplementation(async () => answer({}, 500));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("The check couldn’t be run.");
    expect(slip().getAllByText("Unknown")).toHaveLength(3);
    fetchMock.mockImplementation(async () => answer(snapshot()));
    fireEvent.click(slip().getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(slip().getAllByText("Working")).toHaveLength(3));
  });

  it("lists every contract with its explorer page, then the waiting changes", async () => {
    renderPage();
    await screen.findByText(/Everything checked/);
    expect(screen.getByText(/Holds USDC stakes and pays wins/)).toBeVisible();
    expect(screen.getByText("Dice rules")).toBeVisible();
    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.startsWith("https://sepolia.basescan.org/address/"));
    const { contracts, pools, gamesMeta } = state.release;
    expect(hrefs).toHaveLength(Object.keys(contracts).length + pools.length * 2 + gamesMeta.length);
    expect(hrefs).toContain(`https://sepolia.basescan.org/address/${contracts.gameHub}`);
    expect(
      screen.getByRole("heading", { level: 2, name: "Scheduled governance changes" })
    ).toBeVisible();
  });

  it("keeps to the checks on a network without contracts", async () => {
    state.release = undefined;
    fetchMock.mockImplementation(async () => answer(snapshot(["release"])));
    renderPage();
    await screen.findByText(/Something on Base Sepolia/);
    expect(screen.queryByRole("heading", { name: "Contracts" })).toBeNull();
    expect(screen.queryByText("Scheduled governance changes")).toBeNull();
  });
});

describe("ago", () => {
  it("uses the largest whole unit", () => {
    expect(ago(12_400, "en")).toBe("12 seconds ago");
    expect(ago(180_000, "en")).toBe("3 minutes ago");
    expect(ago(7_200_000, "en")).toBe("2 hours ago");
  });
});
