import * as React from "react";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../i18n/locales/en/common.json";
import type { Room } from "../room/use-game-room";
import { RulesSlip } from "./rules-slip";

it("prints the game's rules with today's figures, and closes", () => {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <RulesSlip
        game="Dice"
        rules={{ play: "Roll it.", pays: "It pays." }}
        room={
          {
            chainId: 84532,
            decimals: 6,
            symbol: "USDC",
            minStake: 100_000n,
            maxRounds: 10,
            fee: 10n ** 13n,
            meta: { slug: "dice", module: "0x00000000000000000000000000000000000000aa" },
            release: { refundTimeoutSeconds: 3600 }
          } as unknown as Room
        }
        onClose={onClose}
      />
    </NextIntlClientProvider>
  );
  expect(screen.getByRole("dialog", { name: "Dice rules" })).toBeDefined();
  expect(screen.getByText("Roll it.")).toBeDefined();
  expect(screen.getByText("It pays.")).toBeDefined();
  expect(screen.getByText(/Bets start at 0.10 USDC a round/)).toBeDefined();
  expect(screen.getByText(/after an hour/)).toBeDefined();
  expect(screen.getByRole("link", { name: "Read the contract" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Close the rules" }));
  expect(onClose).toHaveBeenCalled();
});
