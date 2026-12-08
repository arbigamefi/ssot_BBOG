import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import { getMessages } from "../../i18n/messages";

const series = vi.hoisted(() => ({ value: {} as Record<string, unknown>, calls: [] as unknown[] }));
vi.mock("../casino/use-casino-stats", () => ({
  useCasinoTimeseries: (input: unknown) => {
    series.calls.push(input);
    return series.value;
  }
}));
vi.mock("../governance/governance-queue", () => ({ GovernanceQueue: () => null }));

import { HistoryRow } from "./history-section";
import { ResultsSection } from "./results-section";
import { POOL_RULES, RulesSection } from "./rules-section";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";

function show(children: React.ReactNode, locale: "en" | "zh-Hans" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={getMessages(locale) as any} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}
const pool = (overrides: Record<string, unknown> = {}) =>
  ({
    decimals: 6,
    symbol: "USDC",
    asset: { address: A, decimals: 6, symbol: "USDC" },
    sharesAsset: false,
    snapshot: { totalTurnover: 100_000_000n, totalPayoutGross: 98_000_000n, totalBetsHeld: 4n },
    ...overrides
  }) as any;

beforeEach(() => {
  series.calls = [];
  series.value = {
    data: {
      source: "postgres",
      points: [
        { date: "2026-12-05", turnover: "10000000", payoutGross: "16000000", payoutNet: "1" },
        { date: "2026-12-06", turnover: "20000000", payoutGross: "12000000", payoutNet: "1" }
      ]
    }
  };
});
afterEach(() => cleanup());

describe("what the games have made", () => {
  it("prints stakes minus gross winnings from the Bank's lifetime counters", () => {
    const { container } = show(<ResultsSection pool={pool()} />);
    expect(container.textContent).toContain("+2.00");
    expect(screen.getByText("2.00%")).toBeTruthy();
    expect(screen.getByText(/It is not what any one deposit earned/)).toBeTruthy();
  });

  it("prints a loss with a minus, in the same ink", () => {
    const { container } = show(
      <ResultsSection
        pool={pool({
          snapshot: { totalTurnover: 10n ** 8n, totalPayoutGross: 103_000_000n, totalBetsHeld: 4n }
        })}
      />
    );
    expect(container.textContent).toContain("−3.00");
  });

  it("charts the running result on gross winnings and reads out the day under the pointer", () => {
    show(<ResultsSection pool={pool()} />);
    expect(screen.getByRole("img", { name: "Running result: +2.00 USDC" })).toBeTruthy();
    expect(screen.getByText("+8.00 USDC")).toBeTruthy();
    const chart = screen.getByTestId("results-chart");
    chart.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    // jsdom has no PointerEvent, so a mouse event carries the position.
    fireEvent(chart, new MouseEvent("pointermove", { bubbles: true, clientX: 0 }));
    // The first day alone: its running result and its own result are the same loss.
    expect(screen.getAllByText("−6.00 USDC")).toHaveLength(2);
  });

  it("puts each day at its date, level across the days without bets", () => {
    const day = (date: string) => ({ date, turnover: "1000000", payoutGross: "0" });
    series.value = {
      data: { source: "postgres", points: ["2026-11-01", "2026-11-02", "2026-11-11"].map(day) }
    };
    const { container } = show(<ResultsSection pool={pool()} />);
    expect(container.querySelector("path")!.getAttribute("d")).toBe(
      "M0.0,118.0L60.0,62.0H540.0L600.0,6.0"
    );
  });

  it("asks the index for the pool's asset and the chosen days", () => {
    show(<ResultsSection pool={pool()} />);
    expect(series.calls.at(-1)).toEqual({ asset: A, days: 30, enabled: true });
    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    expect(series.calls.at(-1)).toEqual({ asset: A, days: 90, enabled: true });
  });

  it("says so, instead of charting, when pools share a token, the index is down or no bet settled", () => {
    show(<ResultsSection pool={pool({ sharesAsset: true })} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/cannot be split between pools/)).toBeTruthy();
    cleanup();
    series.value = { data: { source: "unavailable", points: [] } };
    show(<ResultsSection pool={pool()} />);
    expect(screen.getByText("The daily results cannot be read right now.")).toBeTruthy();
    cleanup();
    series.value = { data: { source: "postgres", points: [] } };
    show(<ResultsSection pool={pool()} />);
    expect(screen.getByText("No bets in these days.")).toBeTruthy();
    cleanup();
    show(
      <ResultsSection
        pool={pool({ snapshot: { totalTurnover: 0n, totalPayoutGross: 0n, totalBetsHeld: 0n } })}
      />
    );
    expect(screen.getByText("No bets have settled in this pool yet.")).toBeTruthy();
  });

  it("prints nothing when the chain was not read, never a zero", () => {
    const { container } = show(<ResultsSection pool={pool({ snapshot: undefined })} />);
    expect(container.textContent).toBe("");
  });
});

describe("the pool's rules", () => {
  it("links to the full disclaimer", () => {
    show(<RulesSection />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/legal/disclaimer");
  });

  it.each(["en", "zh-Hans", "pt-BR", "ru", "tr"] as const)("states every rule in %s", (locale) => {
    const own = getMessages(locale) as any;
    const english = getMessages("en") as any;
    expect(Object.keys(own.liquidity.rules.items)).toEqual([...POOL_RULES]);
    for (const key of POOL_RULES) {
      const { title, detail } = own.liquidity.rules.items[key];
      expect(title).toBeTruthy();
      expect(detail).toBeTruthy();
      if (locale !== "en") expect(detail).not.toBe(english.liquidity.rules.items[key].detail);
    }
  });
});

describe("history", () => {
  const row = (entry: Record<string, unknown>) =>
    show(
      <ul>
        <HistoryRow
          entry={{ id: "1", depositId: 7n, txHash: "0xabc", assets: 5_000_000n, ...entry } as any}
          pool={{ chainId: 84532, decimals: 6, symbol: "USDC" }}
        />
      </ul>
    );

  it("keeps the payer apart from the deposit's owner", () => {
    row({ action: "deposit", payer: A, owner: B });
    expect(screen.getByText("Paid by 0x1111…1111 for 0x2222…2222")).toBeTruthy();
    expect(screen.getByText("5 USDC")).toBeTruthy();
  });

  it("names the wallet a withdrawal paid", () => {
    row({ action: "withdraw", owner: B });
    expect(screen.getByText("Paid to 0x2222…2222")).toBeTruthy();
  });

  it("shows an NFT transfer as a change of owner, never as money", () => {
    row({ action: "transfer", from: A, to: B });
    expect(screen.getByText("No payment")).toBeTruthy();
    expect(screen.queryByText("5 USDC")).toBeNull();
  });
});
