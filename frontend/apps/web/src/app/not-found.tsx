import * as React from "react";
import Link from "next/link";

import { OUTLINE_ON_CARBON, PAPER_BUTTON } from "../components/page-styles";
import { StatePage } from "../components/state-page";
import { getRequestI18n } from "../i18n/request";

/** Global 404: the number, printed, and two ways on. */
export default async function NotFound() {
  const { messages } = await getRequestI18n();
  const copy = messages.notFound;

  return (
    <StatePage
      title={copy.title}
      lede={copy.description}
      actions={
        <>
          <Link href="/casino" className={PAPER_BUTTON}>
            {copy.casino}
          </Link>
          <Link href="/" className={OUTLINE_ON_CARBON}>
            {copy.home}
          </Link>
        </>
      }
      paper={
        <p aria-hidden="true" className="text-center font-print text-display font-extrabold">
          404
        </p>
      }
    />
  );
}
