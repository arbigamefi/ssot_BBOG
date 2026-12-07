"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useRelease } from "../../../ssot/release/ReleaseProvider";
import { useGameStubs } from "../game-stubs";
import { inLobbyOrder } from "../lobby-order";
import { TableVignette, TableVignetteDefs } from "../table-vignettes";
import { FOCUS_ON_CARBON } from "./styles";

/**
 * The way from one table straight to another: every open game as a table seen from across the
 * floor, the one you are at lit. On a phone the row scrolls sideways and starts on your own table.
 */
export function TableSwitch({ current }: { current: string | undefined }) {
  const t = useTranslations("casino.table.switch");
  const names = useTranslations("casino.room.names");
  const { release } = useRelease();
  const tables = inLobbyOrder(useGameStubs(release?.gamesMeta, release?.defaultHouseEdgeBps ?? 0));
  const listRef = React.useRef<HTMLUListElement>(null);

  // The row only, never the page: scrollIntoView would move both.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const here = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !here) return;
    const row = list.getBoundingClientRect();
    const own = here.getBoundingClientRect();
    list.scrollLeft += own.left + own.width / 2 - (row.left + row.width / 2);
  }, [current, tables.length]);

  return (
    <nav aria-label={t("label")} className="house-lights bg-carbon">
      <TableVignetteDefs />
      <div className="mx-auto box-content max-w-page px-gutter pt-3 max-[720px]:px-0">
        <ul
          ref={listRef}
          className="m-0 -ml-[7px] flex list-none items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none] max-[720px]:gap-1 max-[720px]:ml-0 max-[720px]:px-3"
        >
          {tables.map((table) => (
            <li key={table.slug} className="shrink-0">
              <Link
                href={table.href}
                aria-current={table.slug === current ? "page" : undefined}
                className={`group grid min-w-[92px] justify-items-center gap-1.5 rounded-sheet px-1.5 py-1 text-center text-[13px] max-[720px]:text-[12px] leading-tight whitespace-nowrap text-on-carbon-muted hover:text-paper aria-[current]:font-semibold aria-[current]:text-paper max-[720px]:min-w-[70px] ${FOCUS_ON_CARBON}`}
              >
                <span className="table-mini w-[78px] max-[720px]:w-[60px]">
                  <TableVignette slug={table.slug} />
                </span>
                {names(table.key)}
              </Link>
            </li>
          ))}
          <li className="ml-auto shrink-0 pl-3">
            <Link
              href="/casino"
              className={`inline-flex min-h-11 items-center text-note whitespace-nowrap text-on-carbon-muted underline decoration-1 underline-offset-4 hover:text-paper ${FOCUS_ON_CARBON}`}
            >
              {t("all")}
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}
