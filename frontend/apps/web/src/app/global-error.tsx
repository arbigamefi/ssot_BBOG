"use client";

import * as React from "react";

import {
  ARBI_LOCALE_COOKIE,
  defaultLocale,
  localeFromAcceptLanguage,
  normalizeLocale,
  type AppLocale
} from "../i18n/config";

// The Carbon copy tokens, with their values in case the stylesheet did not load.
const CARBON = "hsl(var(--carbon, 236.4 55.4% 23.7%))";
const PAPER = "hsl(var(--paper, 80 12% 95.1%))";
const INK = "hsl(var(--ink, 237.5 58.4% 39.6%))";
const ON_CARBON_MUTED = "hsl(var(--on-carbon-muted, 234.9 41.2% 83.3%))";

const COPY: Record<AppLocale, { title: string; body: string; errorId: string; retry: string }> = {
  en: {
    title: "The site didn’t load.",
    body: "Try again. Your bets and your money are on the blockchain and are not affected.",
    errorId: "Error ID",
    retry: "Try again"
  },
  "zh-Hans": {
    title: "网站没能打开。",
    body: "请重试。你的投注和资金都在区块链上，不受影响。",
    errorId: "错误编号",
    retry: "重试"
  },
  "pt-BR": {
    title: "O site não carregou.",
    body: "Tente novamente. Suas apostas e seu dinheiro estão na blockchain e não são afetados.",
    errorId: "ID do erro",
    retry: "Tentar novamente"
  },
  ru: {
    title: "Сайт не загрузился.",
    body: "Попробуйте ещё раз. Ваши ставки и деньги находятся в блокчейне, на них это не влияет.",
    errorId: "Номер ошибки",
    retry: "Попробовать ещё раз"
  },
  tr: {
    title: "Site yüklenemedi.",
    body: "Tekrar deneyin. Bahisleriniz ve paranız blokzincirdedir, bundan etkilenmez.",
    errorId: "Hata kimliği",
    retry: "Tekrar dene"
  }
};

function readLocale(): AppLocale {
  const cookie = new RegExp(`(?:^|; )${ARBI_LOCALE_COOKIE}=([^;]+)`).exec(document.cookie)?.[1];
  return (
    normalizeLocale(cookie) ??
    localeFromAcceptLanguage(navigator.languages.join(",")) ??
    defaultLocale
  );
}

/**
 * Global error boundary: catches errors in the root layout itself. The layout, its providers and
 * possibly the stylesheet are gone, so it brings its own document, copy and styles.
 */
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = React.useState<AppLocale>(defaultLocale);
  const copy = COPY[locale];

  React.useEffect(() => {
    setLocale(readLocale());
    console.error("[GlobalErrorBoundary]", error);
    (
      window as Window & { __ssotCaptureException?: (error: unknown) => void }
    ).__ssotCaptureException?.(error);
  }, [error]);

  return (
    <html lang={locale}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          alignItems: "center",
          background: CARBON,
          color: PAPER,
          fontFamily: "system-ui, -apple-system, sans-serif"
        }}
      >
        <main style={{ maxWidth: 560, padding: "48px 24px", margin: "0 auto" }}>
          <h1 style={{ margin: 0, fontSize: 44, lineHeight: 1.05, fontWeight: 800 }}>
            {copy.title}
          </h1>
          <p style={{ margin: "24px 0 0", fontSize: 18, lineHeight: 1.5, color: ON_CARBON_MUTED }}>
            {copy.body}
          </p>
          {error.digest ? (
            <p style={{ margin: "16px 0 0", fontSize: 14, color: ON_CARBON_MUTED }}>
              {copy.errorId} {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 32,
              minHeight: 48,
              padding: "0 20px",
              border: 0,
              borderRadius: 4,
              background: PAPER,
              color: INK,
              font: "inherit",
              fontWeight: 600,
              cursor: "pointer"
            }}
          >
            {copy.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
