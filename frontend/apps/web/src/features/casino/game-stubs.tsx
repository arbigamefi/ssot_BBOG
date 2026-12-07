"use client";

import * as React from "react";

import type { SignedAmount } from "../../lib/amount";
import { GAME_SLUGS, gameKey, type GameSlug } from "./games";
import { topMultiplier } from "./lobby-odds";
import { TicketStub } from "../../components/ticket-stub";
import { useDisabledGameIds } from "./use-disabled-games";

export type GameStub = {
  slug: GameSlug;
  /** The game's i18n key, such as `coinToss`. */
  key: string;
  href: string;
  multiplier: SignedAmount;
  fixed: boolean;
};

/**
 * One stub per game the release ships and GameHub has not disabled, in the floor's order, each with
 * its top multiplier after the release's house edge. Without a release, every game has one.
 */
export function useGameStubs(
  gamesMeta: readonly { slug: string; gameId: string }[] | undefined,
  houseEdgeBps: number
): GameStub[] {
  const disabled = useDisabledGameIds();
  return React.useMemo(
    () =>
      GAME_SLUGS.filter((slug) => {
        if (!gamesMeta?.length) return true;
        const game = gamesMeta.find((item) => item.slug === slug);
        return game && !disabled?.has(game.gameId.toLowerCase());
      }).map((slug) => {
        const { value, fixed } = topMultiplier(slug, houseEdgeBps);
        return { slug, key: gameKey(slug), href: `/casino/${slug}`, multiplier: value, fixed };
      }),
    [disabled, gamesMeta, houseEdgeBps]
  );
}

/** Game stubs on paper, two to a row on wide screens. */
export function GameStubList({
  stubs,
  title,
  detail,
  pays,
  upTo
}: {
  stubs: readonly GameStub[];
  title: (stub: GameStub) => string;
  detail: (stub: GameStub) => React.ReactNode;
  pays: string;
  upTo: string;
}) {
  return (
    <ul className="grid grid-cols-1 gap-columns lg:col-span-12 lg:grid-cols-2">
      {stubs.map((stub) => (
        <li key={stub.slug} data-slug={stub.slug}>
          <TicketStub
            href={stub.href}
            title={title(stub)}
            detail={detail(stub)}
            label={stub.fixed ? pays : upTo}
            value={stub.multiplier}
            suffix="×"
          />
        </li>
      ))}
    </ul>
  );
}
