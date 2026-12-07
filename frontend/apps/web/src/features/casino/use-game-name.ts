"use client";

import { useTranslations } from "next-intl";

import { gameKey } from "./game-key";

/** A game's name in the reader's language, else the release's own label for it. */
export function useGameName() {
  const t = useTranslations("casino.room.names");
  return (game?: { slug?: string; label?: string }) => {
    const key = game?.slug ? gameKey(game.slug) : undefined;
    return key && t.has(key) ? t(key) : game?.label;
  };
}
