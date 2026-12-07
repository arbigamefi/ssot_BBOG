import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { BetRow } from "@ssot/ssot/indexer";

import en from "../../../i18n/locales/en/common.json";
import type { GameRoom } from "../room/use-game-room";
import { DiceReceipts } from "./dice-sections";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

describe("DiceReceipts", () => {
  it("dates a bet from the index's millisecond time", () => {
    const tx = `0x${"ab".repeat(32)}`;
    const row = {
      id: "84532:0x00000000000000000000000000000000000000aa:14",
      chainId: 84532,
      gameHub: "0x00000000000000000000000000000000000000aa",
      betId: "14",
      state: "finalized",
      stake: "1000000",
      payoutGross: "0",
      payout: "0",
      refundAmount: "0",
      terminalTxHash: tx,
      lastTxHash: tx,
      lastEventName: "BetFinalized",
      placedAt: Date.UTC(2026, 10, 9, 5, 48),
      updatedAt: Date.UTC(2026, 10, 9, 5, 49),
      updatedBlock: 2
    } as BetRow;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <DiceReceipts
            room={{ chainId: 84532, assetDecimals: 6 } as GameRoom}
            rows={[row]}
            status="ready"
            testnet
            chainName="Base Sepolia"
          />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    expect(screen.getByRole("link").textContent).toContain("Nov 9, 2026");
  });
});
