import { expect, type Page } from "@playwright/test";
import { embeddedChainIds } from "@ssot/ssot/release";

import { TERMS_VERSION } from "../src/config/legal";

const hasRelease = embeddedChainIds.length > 0;

export const coreRoutes = [
  { path: "/portfolio", heading: "Portfolio" },
  { path: "/portfolio/activity", heading: "Your bets" },
  { path: "/liquidity", heading: "Fund the house pool" },
  { path: "/rewards", heading: "Refer players, share the house edge" },
  { path: "/ops", heading: "Release and worker pulse." },
  { path: "/support", heading: "Help" },
  { path: "/status", heading: "System status" },
  { path: "/legal/privacy", heading: "Privacy Policy" }
] as const;

export const accessibilityRoutes = [
  { path: "/", heading: "Every bet prints a receipt." },
  { path: "/casino", heading: "Pick a game." },
  { path: "/casino/dice", heading: hasRelease ? "Dice" : "Game not found" },
  ...coreRoutes
] as const;

export async function useEnglishLocale(page: Page) {
  await page.context().setExtraHTTPHeaders({ "accept-language": "en-US,en;q=0.9" });
  await page.context().addCookies([
    {
      name: "arbi-locale",
      value: "en",
      url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000"
    }
  ]);
}

export async function clearComplianceGate(page: Page) {
  await useEnglishLocale(page);
  await page.addInitScript((version) => {
    window.localStorage.setItem("arbigamefi.compliance.age.v1", JSON.stringify(true));
    window.localStorage.setItem(
      "arbigamefi.compliance.terms.v1",
      JSON.stringify({ version, acceptedAt: Date.now() })
    );
    window.localStorage.setItem("arbigamefi.compliance.cookies.v1", JSON.stringify("rejected"));
  }, TERMS_VERSION);
}

export async function gotoReady(page: Page, path: string) {
  const response = await page.goto(path, { waitUntil: "commit" });
  expect(response?.status(), path).toBeLessThan(400);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(
    /Application error|Internal Server Error|This page didn’t load/i
  );
  return response;
}

export async function expectRouteContent(
  page: Page,
  route: { path: string; heading: string | RegExp }
) {
  await expect(
    page.getByRole("main").getByRole("heading", { name: route.heading, exact: true })
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("nextjs-portal")).toHaveCount(0);
}
