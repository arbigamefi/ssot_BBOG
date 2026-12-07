import { OG_CONTENT_TYPE, OG_SIZE, renderOgCard } from "../../og/render";

export const alt = "ArbiGameFi — help";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  return renderOgCard({
    eyebrow: "Help",
    title: "Help with a bet, a wallet or a payout.",
    subtitle: "What a bet costs, what to do when one is stuck, and how to check a result.",
    badge: "Help",
    stat: "Help",
    tone: "muted",
    visualKind: "support",
    variant: "utility",
    footerItems: ["Official channels", "Public receipts", "Your own wallet"]
  });
}
