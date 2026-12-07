import { OG_CONTENT_TYPE, OG_SIZE, renderPageCard } from "./og/render";
import messages from "../i18n/locales/en/common.json";

export const alt = "ArbiGameFi";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// For the home page and any page without a card of its own.
export default function OpengraphImage() {
  return renderPageCard({ title: messages.home.hero.title, text: messages.home.hero.lede });
}
