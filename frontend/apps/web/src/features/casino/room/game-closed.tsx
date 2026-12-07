import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { OUTLINE_ON_CARBON, PAPER_BUTTON } from "../../../components/page-styles";
import { StatePage } from "../../../components/state-page";

/** A disabled game takes no new bets for good; its accepted bets still settle (ADR-0037 §6). */
export function GameClosedState({ gameName }: { gameName: string }) {
  const t = useTranslations("casino.room.closed");
  return (
    <StatePage
      testId="game-closed"
      title={t("title", { game: gameName })}
      lede={t("body")}
      actions={
        <>
          <Link href="/casino" className={PAPER_BUTTON}>
            {t("browse")}
          </Link>
          <Link href="/portfolio/activity" className={OUTLINE_ON_CARBON}>
            {t("viewBets")}
          </Link>
        </>
      }
    />
  );
}

/** A game this network's release does not have. */
export function GameMissingState() {
  const t = useTranslations("casino.room");
  return (
    <StatePage
      title={t("empty.title")}
      lede={t("empty.body")}
      actions={
        <Link href="/casino" className={PAPER_BUTTON}>
          {t("closed.browse")}
        </Link>
      }
    />
  );
}
