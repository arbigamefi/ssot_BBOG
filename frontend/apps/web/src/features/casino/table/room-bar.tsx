"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { QuestionMarkCircleIcon } from "@heroicons/react/24/outline";

import { FOCUS_ON_CARBON } from "../../../components/styles";
import { useRelease } from "../../../ssot/release/release-provider";
import { useGameStubs } from "../game-stubs";
import { SoundButton } from "./sound";
import { ROOM_CONTROL } from "./styles";

/**
 * The bar over every table: the way to the other games on the left, the room's rules and sound on
 * the right. On a phone the games scroll sideways, starting on your own.
 */
export function RoomBar({
  current,
  onRules
}: {
  current: string | undefined;
  onRules: () => void;
}) {
  const t = useTranslations("casino.table.bar");
  const names = useTranslations("casino.room.names");
  const { release } = useRelease();
  const games = useGameStubs(release?.gamesMeta, release?.defaultHouseEdgeBps ?? 0);
  const listRef = React.useRef<HTMLUListElement>(null);

  // The row only, never the page: scrollIntoView would move both.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const here = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !here) return;
    const row = list.getBoundingClientRect();
    const own = here.getBoundingClientRect();
    list.scrollLeft += own.left + own.width / 2 - (row.left + row.width / 2);
  }, [current, games.length]);

  return (
    <div className="house-lights mx-auto box-content flex max-w-page items-center gap-x-8 px-gutter pt-2 max-[720px]:gap-x-2 max-[720px]:pt-0">
      <nav aria-label={t("games")} className="min-w-0 flex-1">
        <ul
          ref={listRef}
          className="m-0 -mx-2 flex list-none gap-x-6 overflow-x-auto px-2 max-[1080px]:pr-6 [scrollbar-width:none] max-[1080px]:[mask-image:linear-gradient(90deg,transparent,black_8px,black_calc(100%-24px),transparent)]"
        >
          {games.map((game) => (
            <li key={game.slug} className="shrink-0">
              <Link
                href={game.href}
                aria-current={game.slug === current ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap text-on-carbon-muted decoration-2 underline-offset-8 hover:text-paper aria-[current]:font-semibold aria-[current]:text-paper aria-[current]:underline focus-visible:-outline-offset-2! ${FOCUS_ON_CARBON}`}
              >
                {names(game.key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex flex-none items-center gap-x-5 max-[720px]:gap-x-0">
        <button type="button" aria-label={t("rules")} onClick={onRules} className={ROOM_CONTROL}>
          <QuestionMarkCircleIcon aria-hidden className="size-5" />
          <span className="max-[720px]:hidden">{t("rules")}</span>
        </button>
        <SoundButton />
      </div>
    </div>
  );
}
