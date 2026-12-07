import { OG_CONTENT_TYPE, OG_SIZE, renderPageCard } from "../../og/render";
import messages from "../../../i18n/locales/en/common.json";

export const alt = "ArbiGameFi: liquidity";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  const { title, description } = messages.metadata.pages.liquidity;
  return renderPageCard({ title, text: description });
}
