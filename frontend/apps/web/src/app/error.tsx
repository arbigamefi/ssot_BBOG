"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { OUTLINE_ON_CARBON, PAPER_BUTTON } from "../components/page-styles";
import { StatePage } from "../components/state-page";

/** A page that crashed: try again, or bring the printed error number to support. */
export default function ErrorPage({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("app.errors");

  React.useEffect(() => {
    console.error("[ErrorBoundary]", error);
    (
      window as Window & { __ssotCaptureException?: (error: unknown) => void }
    ).__ssotCaptureException?.(error);
  }, [error]);

  return (
    <StatePage
      title={t("boundaryTitle")}
      lede={t(error.digest ? "unexpected" : "unexpectedNoId")}
      actions={
        <>
          <button type="button" onClick={reset} className={PAPER_BUTTON}>
            {t("tryAgain")}
          </button>
          <Link href="/support#contact" className={OUTLINE_ON_CARBON}>
            {t("getHelp")}
          </Link>
        </>
      }
      paper={
        error.digest ? (
          <p className="flex items-baseline gap-2">
            <span>{t("errorId")}</span>
            <span aria-hidden="true" className="print-leader" />
            <span className="font-print font-extrabold break-all">{error.digest}</span>
          </p>
        ) : undefined
      }
    />
  );
}
