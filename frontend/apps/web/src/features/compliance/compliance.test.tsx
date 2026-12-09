import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TERMS_VERSION } from "../../config/legal";
import en from "../../i18n/locales/en/common.json";
import {
  AgeTermsGate,
  ComplianceProvider,
  CookieConsentBanner,
  ResponsibleGamblingDialog,
  SelfExclusionGate,
  useCompliance
} from "./index";

const state = vi.hoisted(() => ({ pathname: "/casino/dice" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

const DAY = 24 * 60 * 60 * 1000;
const TERMS_KEY = "arbigamefi.compliance.terms.v1";
const LIMITS_KEY = "arbigamefi.compliance.rg.v1";

const store = (key: string, value: unknown) =>
  window.localStorage.setItem(key, JSON.stringify(value));
const stored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? "null");

function acceptEntry(version = TERMS_VERSION) {
  store("arbigamefi.compliance.age.v1", true);
  store(TERMS_KEY, { version, acceptedAt: 1 });
}

function renderIn(children: React.ReactNode) {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <ComplianceProvider>{children}</ComplianceProvider>
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  state.pathname = "/casino/dice";
});
afterEach(cleanup);

describe("entry gate", () => {
  it("blocks entry until age, local law and the terms are all confirmed", () => {
    renderIn(<AgeTermsGate />);

    const gate = screen.getByRole("dialog", { name: "Before you enter" });
    const enter = within(gate).getByRole("button", { name: "Enter" });
    const boxes = within(gate).getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    boxes.slice(0, 2).forEach((box) => fireEvent.click(box));
    expect(enter).toBeDisabled();

    // Nothing but its own buttons ends it.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(within(gate).queryByRole("button", { name: "Close" })).toBeNull();

    fireEvent.click(boxes[2]!);
    fireEvent.click(enter);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored("arbigamefi.compliance.age.v1")).toBe(true);
    expect(stored(TERMS_KEY).version).toBe(TERMS_VERSION);
  });

  it("links the documents it asks to accept", () => {
    renderIn(<AgeTermsGate />);
    expect(screen.getByRole("link", { name: "Terms of Service" })).toHaveAttribute(
      "href",
      "/legal/terms"
    );
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/legal/privacy"
    );
  });

  it("asks a player who accepted an earlier version again, and says why", () => {
    acceptEntry("2026-05-28");
    renderIn(<AgeTermsGate />);
    const gate = screen.getByRole("dialog", { name: "Our terms have changed" });
    within(gate)
      .getAllByRole("checkbox")
      .forEach((box) => fireEvent.click(box));
    fireEvent.click(within(gate).getByRole("button", { name: "Enter" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored(TERMS_KEY).version).toBe(TERMS_VERSION);
  });

  it("stays away once the current terms are accepted", () => {
    acceptEntry();
    renderIn(<AgeTermsGate />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each(["/", "/legal/terms", "/support"])(
    "does not gate %s, so the terms can be read",
    (path) => {
      state.pathname = path;
      renderIn(<AgeTermsGate />);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  );

  it.each(["/casino", "/casino/roulette", "/liquidity"])("gates %s", (path) => {
    state.pathname = path;
    renderIn(<AgeTermsGate />);
    expect(screen.getByRole("dialog")).toBeVisible();
  });
});

describe("entry gate on the liquidity page", () => {
  function Probe() {
    const { withdrawOnly, setWithdrawOnly } = useCompliance();
    return (
      <button type="button" onClick={() => setWithdrawOnly(false)}>
        {withdrawOnly ? "withdraw only" : "open"}
      </button>
    );
  }

  it("lets a provider out with their money without accepting, and asks again to deposit", () => {
    state.pathname = "/liquidity";
    renderIn(
      <>
        <AgeTermsGate />
        <Probe />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Withdraw only" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored(TERMS_KEY)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "withdraw only" }));
    expect(screen.getByRole("dialog", { name: "Before you enter" })).toBeVisible();
  });

  it("gives the games no way around it", () => {
    renderIn(<AgeTermsGate />);
    expect(screen.queryByRole("button", { name: "Withdraw only" })).toBeNull();
  });

  it("is the only one there: self-exclusion never blocks a withdrawal", () => {
    store(LIMITS_KEY, { selfExcludedUntil: Date.now() + 60_000 });
    state.pathname = "/liquidity";
    renderIn(
      <SelfExclusionGate>
        <div data-testid="slip">slip</div>
      </SelfExclusionGate>
    );
    expect(screen.getByTestId("slip")).toBeVisible();
  });
});

describe("cookie strip", () => {
  it("keeps analytics consent null until it is answered", () => {
    function Probe() {
      const { cookieConsent } = useCompliance();
      return <span data-testid="consent">{String(cookieConsent)}</span>;
    }
    acceptEntry();
    renderIn(
      <>
        <Probe />
        <CookieConsentBanner />
      </>
    );
    expect(screen.getByTestId("consent")).toHaveTextContent("null");
    // Neither answer is the easier one.
    expect(screen.getByRole("button", { name: "Accept" }).className).toBe(
      screen.getByRole("button", { name: "Reject" }).className
    );
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByTestId("consent")).toHaveTextContent("accepted");
    expect(screen.queryByRole("region")).toBeNull();
  });
});

describe("self-exclusion", () => {
  const gate = (
    <SelfExclusionGate>
      <div data-testid="game">game content</div>
    </SelfExclusionGate>
  );

  it("hard-blocks wager routes while it runs", () => {
    store(LIMITS_KEY, { selfExcludedUntil: Date.now() + 60_000 });
    renderIn(gate);
    expect(screen.queryByTestId("game")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "You are self-excluded." })).toBeVisible();
    expect(screen.getByRole("link", { name: "Get help" })).toHaveAttribute(
      "href",
      "/support#control"
    );
  });

  it("lets other pages through while it runs, and every page once it has expired", () => {
    store(LIMITS_KEY, { selfExcludedUntil: Date.now() + 60_000 });
    state.pathname = "/portfolio/activity";
    renderIn(gate);
    expect(screen.getByTestId("game")).toBeVisible();

    cleanup();
    store(LIMITS_KEY, { selfExcludedUntil: Date.now() - 1000 });
    state.pathname = "/casino/dice";
    renderIn(gate);
    expect(screen.getByTestId("game")).toBeVisible();
  });
});

describe("responsible gambling dialog", () => {
  function Opener() {
    const { openRgDialog } = useCompliance();
    return (
      <button type="button" onClick={openRgDialog}>
        open
      </button>
    );
  }
  function openDialog() {
    renderIn(
      <>
        <Opener />
        <ResponsibleGamblingDialog />
      </>
    );
    fireEvent.click(screen.getByText("open"));
    return within(screen.getByRole("dialog", { name: "Responsible gambling" }));
  }

  it("offers only what it applies: a session reminder and self-exclusion, no daily limits", () => {
    const dialog = openDialog();
    expect(dialog.getAllByRole("textbox")).toHaveLength(1);

    const field = dialog.getByRole("textbox", { name: "Remind me every" });
    fireEvent.change(field, { target: { value: "4x5" } });
    expect(field).toHaveValue("45");
    fireEvent.click(dialog.getByRole("button", { name: "Save reminder" }));
    expect(stored(LIMITS_KEY)).toEqual({ sessionReminderMinutes: 45 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on Escape and with its button", () => {
    let dialog = openDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    dialog = openDialog();
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirms a self-exclusion on the slip before it starts", () => {
    const dialog = openDialog();
    fireEvent.click(dialog.getByRole("button", { name: "7 days" }));
    expect(dialog.getByText(/Block bets in this browser for 7 days\?/)).toBeVisible();
    expect(stored(LIMITS_KEY)).toBeNull();

    fireEvent.click(dialog.getByRole("button", { name: "Go back" }));
    fireEvent.click(dialog.getByRole("button", { name: "30 days" }));
    fireEvent.click(dialog.getByRole("button", { name: "Block bets for 30 days" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    const until = stored(LIMITS_KEY).selfExcludedUntil;
    expect(Math.abs(until - (Date.now() + 30 * DAY))).toBeLessThan(5000);
  });

  it("offers only longer periods while an exclusion runs", () => {
    const until = Date.now() + 20 * DAY;
    store(LIMITS_KEY, { selfExcludedUntil: until });
    const dialog = openDialog();
    expect(dialog.queryByRole("button", { name: "1 day" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "7 days" })).toBeNull();
    expect(dialog.getByRole("button", { name: "30 days" })).toBeVisible();
  });

  it("never cuts a running exclusion short", () => {
    const until = Date.now() + 20 * DAY;
    store(LIMITS_KEY, { selfExcludedUntil: until });
    function Shorten() {
      const { selfExclude } = useCompliance();
      return (
        <button type="button" onClick={() => selfExclude(DAY)}>
          shorten
        </button>
      );
    }
    renderIn(<Shorten />);
    fireEvent.click(screen.getByText("shorten"));
    expect(stored(LIMITS_KEY).selfExcludedUntil).toBe(until);
  });
});
