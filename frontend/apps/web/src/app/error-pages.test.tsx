import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../i18n/locales/en/common.json";

vi.mock("../i18n/request", () => ({
  getRequestI18n: async () => ({ locale: "en", messages: en })
}));

import ErrorPage from "./error";
import GlobalError from "./global-error";
import NotFound from "./not-found";

function renderError(error: Error & { digest?: string }, reset = vi.fn()) {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      onError={(failure) => {
        throw failure;
      }}
    >
      <ErrorPage error={error} reset={reset} />
    </NextIntlClientProvider>
  );
  return reset;
}

describe("error pages", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sends a missing page on to the games or the home page", async () => {
    render(await NotFound());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("This page doesn’t exist.");
    expect(screen.getByRole("link", { name: "See the games" })).toHaveAttribute("href", "/casino");
    expect(screen.getByRole("link", { name: "Home page" })).toHaveAttribute("href", "/");
  });

  it("prints a crash's number, never its message, and tries again", () => {
    const reset = renderError(
      Object.assign(new Error("execution reverted: 0xdead"), { digest: "2841193" })
    );
    expect(screen.getByText("2841193")).toBeVisible();
    expect(document.body.textContent).not.toContain("execution reverted");
    expect(screen.getByRole("link", { name: "Get help" })).toHaveAttribute(
      "href",
      "/support#contact"
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("asks for no number when the crash has none", () => {
    renderError(new Error("boom"));
    expect(screen.queryByText(/error ID/i)).toBeNull();
  });

  it("stands alone when the layout itself crashes", () => {
    const html = renderToStaticMarkup(
      <GlobalError error={Object.assign(new Error("boom"), { digest: "7" })} reset={vi.fn()} />
    );
    expect(html).toContain("The site didn’t load.");
    expect(html).toContain("Error ID 7");
    expect(html).not.toContain("boom");
  });
});
