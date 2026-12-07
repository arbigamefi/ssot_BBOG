"use client";

import * as React from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { useRelease } from "../../ssot/release/release-provider";
import { useGameStubs } from "./game-stubs";
import { formatWinChance, winChanceRange } from "./lobby-odds";
import { TableVignette, TableVignetteDefs } from "./table-vignettes";

/** Doto's own decimal point disappears at small sizes, so separators are set in the text face. */
function Printed({ text }: { text: string }) {
  return (
    <>
      {text.split(/([.,])/).map((part, i) =>
        part === "." || part === "," ? (
          <span key={i} className="font-text font-semibold">
            {part}
          </span>
        ) : (
          part
        )
      )}
    </>
  );
}

/** Every game taking bets, with its name, its win chance and what a screen reader says of it. */
function useLobbyTables() {
  const t = useTranslations("casino.lobby.games");
  const names = useTranslations("casino.room.names");
  const locale = useLocale();
  const { release } = useRelease();
  const houseEdgeBps = release?.defaultHouseEdgeBps ?? 0;
  return useGameStubs(release?.gamesMeta, houseEdgeBps).map((stub) => {
    const [low, high] = winChanceRange(stub.slug, houseEdgeBps);
    const from = formatWinChance(low, locale);
    const to = formatWinChance(high, locale);
    const name = names(stub.key);
    const multiplier = `${stub.multiplier.whole}.${stub.multiplier.fraction.padEnd(2, "0")}`;
    return {
      ...stub,
      name,
      chance: from === to ? from : t("range", { from, to }),
      label: t("label", {
        name,
        line: t(`items.${stub.key}`),
        chance: from === to ? from : t("rangeSpoken", { from, to }),
        pays: t(stub.fixed ? "paysFixed" : "paysUpTo", { multiplier })
      })
    };
  });
}

/**
 * The games as small felt tables, four to a row on wide screens and two on narrower ones: each its
 * room's rail, felt and lamp with the game's piece at rest, and under it, printed on the felt, the
 * name, the win chance and the most one bet pays. Pointing at one dims the lights on the others.
 */
export function LobbyTables({ heading: Name }: { heading: "h2" | "h3" }) {
  const t = useTranslations("casino.lobby.games");
  const tables = useLobbyTables();
  if (tables.length === 0)
    return (
      <p role="status" className="text-on-carbon-muted lg:col-span-8">
        {t("empty")}
      </p>
    );
  return (
    <>
      <TableVignetteDefs />
      <ul className="table-floor grid grid-cols-2 gap-3 min-[561px]:gap-[22px] min-[1101px]:grid-cols-4 lg:col-span-12">
        {tables.map((table) => (
          <li key={table.slug} data-slug={table.slug} className="flex min-w-0">
            <Link
              href={table.href}
              aria-label={table.label}
              className="group table-tile grid min-w-0 flex-1 grid-rows-[auto_1fr_auto] gap-1 px-2.5 pt-1.5 pb-3 text-print focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-paper min-[561px]:gap-1.5 min-[561px]:px-4 min-[561px]:pt-2.5 min-[561px]:pb-4"
            >
              <TableVignette slug={table.slug} />
              <Name className="mt-1 text-[17px] leading-[1.15] font-extrabold decoration-1 underline-offset-[0.2em] group-hover:underline min-[561px]:text-[21px]">
                {table.name}
              </Name>
              <div
                aria-hidden="true"
                className="mt-1 grid grid-cols-1 items-end gap-1.5 border-t border-dashed border-print-faint pt-2 min-[561px]:mt-2 min-[561px]:grid-cols-[auto_auto] min-[561px]:justify-between min-[561px]:gap-x-3 min-[561px]:gap-y-1 min-[561px]:pt-2.5"
              >
                <p className="grid min-w-0 gap-[3px]">
                  <span className="text-[11px] leading-[1.2] text-print-soft min-[561px]:text-[12px]">
                    {t("chance")}
                  </span>
                  <span className="font-print text-[16px] leading-none font-extrabold whitespace-nowrap min-[561px]:text-[20px]">
                    <Printed text={table.chance} />
                  </span>
                </p>
                <p className="grid min-w-0 gap-[3px] min-[561px]:text-right">
                  <span className="text-[11px] leading-[1.2] text-print-soft min-[561px]:text-[12px]">
                    {t(table.fixed ? "pays" : "upTo")}
                  </span>
                  <span className="font-print text-[16px] leading-none font-extrabold whitespace-nowrap min-[561px]:text-[20px]">
                    {table.multiplier.whole}
                    <span className="font-text font-semibold">.</span>
                    {table.multiplier.fraction.padEnd(2, "0")}
                    <small className="ml-px font-text text-[12px] font-semibold">×</small>
                  </span>
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
