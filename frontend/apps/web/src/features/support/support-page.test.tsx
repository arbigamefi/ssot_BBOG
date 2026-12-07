import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";

import en from "../../i18n/locales/en/common.json";
import ptBR from "../../i18n/locales/pt-BR/common.json";
import ru from "../../i18n/locales/ru/common.json";
import tr from "../../i18n/locales/tr/common.json";
import zhHans from "../../i18n/locales/zh-Hans/common.json";

const state = vi.hoisted(() => ({ access: "testnet", openRgDialog: vi.fn() }));

vi.mock("../../config/casino-access", () => ({
  getCasinoAccess: () => state.access,
  isBettingClosed: (access: string) => access === "preview" || access === "lp"
}));
vi.mock("../compliance", () => ({
  useCompliance: () => ({ openRgDialog: state.openRgDialog })
}));
vi.mock("../../ssot/release/release-provider", () => ({
  useRelease: () => ({ chainId: 84532, release: { pools: [{ symbol: "USDC" }] } })
}));

import { SUPPORT_GROUPS, SupportPage } from "./support-page";

function renderPage() {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <SupportPage />
    </NextIntlClientProvider>
  );
}

const answer = (id: string) => within(document.getElementById(id)!);

describe("SupportPage", () => {
  beforeEach(() => {
    state.access = "testnet";
    state.openRgDialog.mockReset();
  });
  afterEach(cleanup);

  it("folds every answer under its question and jumps to each group", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
    for (const group of SUPPORT_GROUPS) {
      expect(document.querySelector(`a[href="#${group.key}"]`)).not.toBeNull();
      for (const item of group.items) {
        expect(answer(item).getByRole("heading", { level: 3 })).toBeVisible();
      }
    }
    const start = answer("start");
    expect(start.getByText(/You need USDC on Base Sepolia/)).not.toBeVisible();
    fireEvent.click(start.getByRole("heading", { level: 3 }));
    expect(start.getByText(/You need USDC on Base Sepolia/)).toBeVisible();
  });

  it("offers the faucets on a test network only", () => {
    renderPage();
    expect(answer("funds").getByRole("link", { name: "Get test USDC" })).toHaveAttribute(
      "href",
      "https://faucet.circle.com"
    );
    cleanup();
    state.access = "live";
    renderPage();
    expect(document.getElementById("funds")).toBeNull();
  });

  it.each(["preview", "lp"])(
    "points to the test network while betting is closed (%s)",
    (access) => {
      state.access = access;
      renderPage();
      fireEvent.click(answer("start").getByRole("heading", { level: 3 }));
      expect(answer("start").getByText(/Betting isn’t open here yet/)).toBeVisible();
      expect(answer("start").getByRole("link", { name: "Play on Base Sepolia" })).toBeVisible();
      expect(answer("start").queryByText(/Connect a wallet/)).toBeNull();
    }
  );

  it("links only the support address and the official channels, and opens the responsible gambling tools", () => {
    const { container } = renderPage();
    expect(screen.getByRole("link", { name: "Ask on Telegram" })).toHaveAttribute(
      "href",
      "https://t.me/arbigamefi"
    );
    expect(screen.getByRole("link", { name: "Ask on X" })).toHaveAttribute(
      "href",
      "https://x.com/arbi_game_fi"
    );
    expect(screen.getByRole("link", { name: "support@arbigamefi.com" })).toHaveAttribute(
      "href",
      "mailto:support@arbigamefi.com"
    );
    expect(container.querySelectorAll("#contact a")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Responsible gambling" }));
    expect(state.openRgDialog).toHaveBeenCalledOnce();
  });

  it.each(Object.entries({ "zh-Hans": zhHans, "pt-BR": ptBR, ru, tr }))(
    "answers every question in %s",
    (_locale, messages) => {
      expect(Object.keys(messages.support.items)).toEqual(Object.keys(en.support.items));
      for (const [key, item] of Object.entries(messages.support.items)) {
        expect(item.a).not.toBe(en.support.items[key as keyof typeof en.support.items].a);
      }
    }
  );
});
