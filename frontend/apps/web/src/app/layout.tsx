import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { Inter } from "next/font/google";
import "../styles/globals.css";

import { AppShell } from "../app-shell/app-shell";
import { Toaster } from "../components/toaster";
import { ProductProviders } from "../app-shell/product-providers";
import { getRequestI18n } from "../i18n/request";
import { IS_INDEXABLE, SITE_URL } from "../config/site";
import { carbonCopyFontVariables } from "../features/home/fonts";

// Self-hosted Inter sets Russian: Schibsted has no Cyrillic.
const inter = Inter({
  preload: false,
  variable: "--font-inter",
  display: "swap"
});

const OG_LOCALE_BY_APP_LOCALE: Record<string, string> = {
  en: "en_US",
  "zh-Hans": "zh_CN",
  "pt-BR": "pt_BR",
  ru: "ru_RU",
  tr: "tr_TR"
};

// `viewport-fit=cover` lets the page extend into the device safe areas so the
// `env(safe-area-inset-*)` padding on the sticky bet bar, bottom sheets, and
// consent/PWA banners actually resolves (it is a no-op without cover). Required
// for correct rendering in wallet in-app browsers and installed PWAs.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export async function generateMetadata(): Promise<Metadata> {
  const { locale, messages } = await getRequestI18n();
  const { siteTitle, titleTemplate, description } = messages.metadata;
  const ogLocale = OG_LOCALE_BY_APP_LOCALE[locale] ?? "en_US";

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: siteTitle,
      template: titleTemplate
    },
    description,
    applicationName: siteTitle,
    // Testnet / preview deployments stay out of the index entirely.
    robots: IS_INDEXABLE ? undefined : { index: false, follow: false },
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
      other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
        ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
        : {}
    },
    icons: {
      icon: [{ url: "/favicon.svg", type: "image/svg+xml" }]
    },
    manifest: "/manifest.json",
    // OG/Twitter images are provided by the file-based `opengraph-image.tsx`
    // convention (dynamic next/og cards), so no explicit `images` here.
    openGraph: {
      siteName: siteTitle,
      title: siteTitle,
      description,
      type: "website",
      locale: ogLocale,
      alternateLocale: Object.values(OG_LOCALE_BY_APP_LOCALE).filter((l) => l !== ogLocale)
    },
    twitter: {
      card: "summary_large_image",
      title: siteTitle,
      description
    }
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, messages } = await getRequestI18n();
  const defaultChainId = process.env.NEXT_PUBLIC_CHAIN_ID;

  return (
    <html lang={locale} className={`${inter.variable} ${carbonCopyFontVariables}`}>
      <body className="min-h-screen">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ProductProviders defaultChainId={defaultChainId}>
            <AppShell>{children}</AppShell>
            <Toaster closeLabel={messages.app.closeMessage} />
          </ProductProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
