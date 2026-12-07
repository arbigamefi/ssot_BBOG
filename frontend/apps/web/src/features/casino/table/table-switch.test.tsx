import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../i18n/locales/en/common.json";

const state = vi.hoisted(() => ({ disabled: undefined as ReadonlySet<string> | undefined }));

vi.mock("../../../ssot/release/release-provider", () => ({
  useRelease: () => ({
    release: {
      defaultHouseEdgeBps: 200,
      gamesMeta: ["keno", "roulette", "dice", "coin-toss"].map((slug) => ({
        slug,
        label: slug,
        gameId: `0x${slug}`
      }))
    }
  })
}));
vi.mock("../use-disabled-games", async (original) => ({
  ...(await original<typeof import("../use-disabled-games")>()),
  useDisabledGameIds: () => state.disabled
}));
vi.mock("../../../ssot/sdk", () => ({ useSSOTSDK: () => ({ sdk: null }) }));

import { TableSwitch } from "./table-switch";

function links() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TableSwitch current="dice" />
    </NextIntlClientProvider>
  );
  return within(screen.getByRole("navigation", { name: "Change tables" })).getAllByRole("link");
}

/** What a link says, without the figures drawn on its little table. */
const label = (link: HTMLElement) => {
  const copy = link.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[aria-hidden]").forEach((node) => node.remove());
  return copy.textContent;
};

describe("TableSwitch", () => {
  beforeEach(() => {
    state.disabled = undefined;
  });
  afterEach(cleanup);

  it("goes straight to every other table, in the lobby's order, then to the lobby", () => {
    const all = links();
    expect(all.map(label)).toEqual(["Coin toss", "Dice", "Roulette", "Keno", "All games"]);
    expect(all.map((link) => link.getAttribute("href"))).toEqual([
      "/casino/coin-toss",
      "/casino/dice",
      "/casino/roulette",
      "/casino/keno",
      "/casino"
    ]);
  });

  it("marks the table you are at", () => {
    expect(
      links()
        .filter((link) => link.getAttribute("aria-current") === "page")
        .map(label)
    ).toEqual(["Dice"]);
  });

  it("leaves out a game that GameHub has disabled", () => {
    state.disabled = new Set(["0xroulette"]);
    expect(links().map(label)).not.toContain("Roulette");
  });
});
