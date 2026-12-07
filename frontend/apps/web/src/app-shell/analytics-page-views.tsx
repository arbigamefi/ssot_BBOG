"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { useCompliance } from "../features/compliance";

const ANALYTICS_ID = process.env.NEXT_PUBLIC_ANALYTICS_ID ?? "";
const ANALYTICS_HOST = process.env.NEXT_PUBLIC_ANALYTICS_HOST ?? "https://plausible.io";

/** Counts page views, and only for a visitor who accepted analytics cookies. */
export function AnalyticsPageViews() {
  return (
    // Reading the query string suspends a prerendered page.
    <React.Suspense fallback={null}>
      <PageViews />
    </React.Suspense>
  );
}

function PageViews() {
  const { cookieConsent } = useCompliance();
  const enabled = cookieConsent === "accepted" && ANALYTICS_ID !== "";
  const pathname = usePathname();
  const searchParams = useSearchParams();

  React.useEffect(() => {
    if (!enabled) return;
    const url = `${ANALYTICS_HOST}/api/event`;
    const body = JSON.stringify({
      d: ANALYTICS_ID,
      n: "pageview",
      r: document.referrer || null,
      u: window.location.href
    });
    try {
      if (navigator.sendBeacon) navigator.sendBeacon(url, body);
      else fetch(url, { body, keepalive: true, method: "POST" }).catch(() => {});
    } catch {
      // Analytics must never break product flows.
    }
  }, [enabled, pathname, searchParams]);

  return null;
}
