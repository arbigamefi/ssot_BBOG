import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

import { RoomBar } from "./room-bar";
import { SoundProvider } from "./sound";

function bar(onRules = () => {}) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SoundProvider>
        <RoomBar current="dice" onRules={onRules} />
      </SoundProvider>
    </NextIntlClientProvider>
  );
}

function links() {
  bar();
  return within(screen.getByRole("navigation", { name: "Games" })).getAllByRole("link");
}

const label = (link: HTMLElement) => link.textContent;

describe("RoomBar", () => {
  beforeEach(() => {
    state.disabled = undefined;
    window.localStorage.clear();
  });
  afterEach(cleanup);

  it("goes straight to every other table, in the lobby's order", () => {
    const all = links();
    expect(all.map(label)).toEqual(["Coin toss", "Dice", "Roulette", "Keno"]);
    expect(all.map((link) => link.getAttribute("href"))).toEqual([
      "/casino/coin-toss",
      "/casino/dice",
      "/casino/roulette",
      "/casino/keno"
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

  it("opens the rules", () => {
    const onRules = vi.fn();
    bar(onRules);
    fireEvent.click(screen.getByRole("button", { name: "Rules" }));
    expect(onRules).toHaveBeenCalled();
  });

  it("keeps sound off until it is turned on, and remembers the choice", () => {
    bar();
    const sound = screen.getByRole("button", { name: "Sound off" });
    expect(sound.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(sound);
    expect(screen.getByRole("button", { name: "Sound on" }).getAttribute("aria-pressed")).toBe(
      "true"
    );
    expect(window.localStorage.getItem("agf-table-sound")).toBe("on");
  });
});
