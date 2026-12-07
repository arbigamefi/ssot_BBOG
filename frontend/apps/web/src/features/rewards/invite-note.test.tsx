import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../i18n/locales/en/common.json";

const state = { invited: undefined as string | undefined, playerBps: 1_000 as number | undefined };

vi.mock("../../ssot/release/release-provider", () => ({ useRelease: () => ({ chainId: 84532 }) }));
vi.mock("./use-rewards", () => ({
  useReferrer: () => ({ invited: state.invited }),
  useRewardPool: () => ({ poolId: 1 }),
  useRewardTerms: (poolId?: number) => ({
    data: poolId == null || state.playerBps == null ? undefined : { playerBps: state.playerBps }
  })
}));

import { InviteNote } from "./invite-note";

function note() {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <InviteNote />
    </NextIntlClientProvider>
  );
  return container;
}

describe("InviteNote", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CASINO_RISK_IN_ENABLED", "true");
    state.invited = "0x1111111111111111111111111111111111111111";
    state.playerBps = 1_000;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("says whose link the visitor came through and what it gives them", () => {
    expect(note()).toHaveTextContent(
      /invited you\. You get back 10% of the house edge on every bet you settle\./
    );
    expect(screen.getByRole("link", { name: "How rewards work" })).toHaveAttribute(
      "href",
      "/rewards"
    );
  });

  it("says nothing without an invitation, before the rate is read, or while betting is closed", () => {
    state.invited = undefined;
    expect(note()).toBeEmptyDOMElement();
    state.invited = "0x1111111111111111111111111111111111111111";
    state.playerBps = undefined;
    expect(note()).toBeEmptyDOMElement();
    state.playerBps = 1_000;
    vi.stubEnv("NEXT_PUBLIC_CASINO_RISK_IN_ENABLED", "false");
    expect(note()).toBeEmptyDOMElement();
  });
});
