import { OG_CONTENT_TYPE, OG_SIZE, renderOgCard } from "../../og/render";

export const alt = "ArbiGameFi — system status";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  return renderOgCard({
    eyebrow: "System status",
    title: "Is everything working?",
    subtitle:
      "Settlement and bet records, every contract the site uses, and rule changes in waiting.",
    badge: "Status",
    stat: "Live",
    tone: "muted",
    visualKind: "status",
    variant: "utility",
    footerItems: ["Public checks", "Contract addresses", "72-hour timelock"]
  });
}
