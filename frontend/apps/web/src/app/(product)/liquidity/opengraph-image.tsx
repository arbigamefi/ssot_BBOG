import { OG_CONTENT_TYPE, OG_SIZE, renderOgCard } from "../../og/render";

export const alt = "ArbiGameFi — the house pool";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function OpengraphImage() {
  return renderOgCard({
    eyebrow: "Liquidity",
    title: "Fund the house pool.",
    subtitle:
      "The house pool is the other side of every bet. A deposit shares the house edge and can lose, in the worst case all of it.",
    stat: "House pool",
    tone: "green",
    visualKind: "liquidity",
    footerItems: ["On-chain balances", "Deposit NFTs", "24-hour lock"]
  });
}
