import { OG_CONTENT_TYPE, OG_SIZE, renderOgCard } from "../../og/render";

export const alt = "ArbiGameFi — referral rewards";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  return renderOgCard({
    eyebrow: "Rewards",
    title: "Refer players, share the house edge.",
    subtitle:
      "Every bet a player you referred settles pays you part of the house edge, and pays them part of it back.",
    stat: "ref",
    tone: "green",
    visualKind: "rewards",
    footerItems: ["On-chain payouts", "Paid in USDC", "Same odds for the player"]
  });
}
