import { OG_CONTENT_TYPE, OG_SIZE, renderPageCard } from "../../../og/render";
import { gameKey } from "../../../../features/casino/game-key";
import { isCasinoModuleSlug } from "../../../../features/casino/modules";
import messages from "../../../../i18n/locales/en/common.json";

export const alt = "ArbiGameFi: casino game";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function OpengraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { names } = messages.casino.room;
  if (!isCasinoModuleSlug(slug)) {
    const { title, description } = messages.metadata.pages.casino;
    return renderPageCard({ title, text: description });
  }
  const key = gameKey(slug) as keyof typeof names;
  return renderPageCard({ title: names[key], text: messages.casino.lobby.games.items[key] });
}
