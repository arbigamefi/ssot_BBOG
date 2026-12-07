import { OG_CONTENT_TYPE, OG_SIZE, renderPageCard } from "../../og/render";
import messages from "../../../i18n/locales/en/common.json";

export const alt = "ArbiGameFi: system status";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  const { title, description } = messages.metadata.pages.status;
  return renderPageCard({ title, text: description });
}
