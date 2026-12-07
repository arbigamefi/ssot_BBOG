import { ImageResponse } from "next/og";

import { OG_COLORS } from "./palette";

// Share cards in Carbon copy (docs/design/01-brand.md). A shared image carries no locale, so every
// card is in English.

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";
export const OG_IMMUTABLE_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "CDN-Cache-Control": "public, max-age=31536000, immutable",
  "Cloudflare-CDN-Cache-Control": "public, max-age=31536000, immutable"
} as const;
export const OG_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "Cloudflare-CDN-Cache-Control": "no-store"
} as const;

const CARD = {
  display: "flex",
  width: "100%",
  height: "100%",
  background: OG_COLORS.carbon,
  color: OG_COLORS.paper
} as const;

/** A page's card: what it is, in words on carbon, over the torn edge of a receipt. */
export function renderPageCard({ title, text }: { title: string; text: string }) {
  return new ImageResponse(
    <div style={{ ...CARD, flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px 0" }}>
        <div style={{ display: "flex", fontSize: 34 }}>ArbiGameFi</div>
        <div
          style={{
            display: "flex",
            marginTop: 64,
            maxWidth: 1000,
            fontSize: title.length > 24 ? 80 : 104,
            lineHeight: 1.05,
            letterSpacing: "-0.03em"
          }}
        >
          {title}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 28,
            maxWidth: 940,
            color: OG_COLORS.onCarbonMuted,
            fontSize: 34,
            lineHeight: 1.35
          }}
        >
          {text}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <TornEdge />
        <div style={{ display: "flex", height: 44, background: OG_COLORS.paper }} />
      </div>
    </div>,
    OG_SIZE
  );
}

/** A settled bet's card: its receipt, hanging out of the top of the carbon. */
export function renderReceiptCard({
  result,
  amount,
  game,
  betId,
  network,
  headers
}: {
  /** What happened, such as "Won". */
  result: string;
  amount: string;
  game: string;
  betId: string;
  network: string;
  headers: HeadersInit;
}) {
  return new ImageResponse(
    <div style={{ ...CARD, justifyContent: "space-between", padding: "0 72px" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 440,
          padding: "64px 0"
        }}
      >
        <div style={{ display: "flex", fontSize: 34 }}>ArbiGameFi</div>
        <div
          style={{
            display: "flex",
            fontSize: 80,
            lineHeight: 1.05,
            letterSpacing: "-0.03em"
          }}
        >
          Every bet prints a receipt.
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", width: 540 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            padding: "56px 48px 36px",
            background: OG_COLORS.paper,
            color: OG_COLORS.ink
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28 }}>
            <span>Bet #{betId}</span>
            <span style={{ color: OG_COLORS.faded }}>{network}</span>
          </div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 48 }}>{game}</div>
          <div
            style={{
              display: "flex",
              margin: "36px 0",
              borderTop: `4px dashed ${OG_COLORS.thermal}`
            }}
          />
          <div style={{ display: "flex", color: OG_COLORS.faded, fontSize: 32 }}>{result}</div>
          <div
            style={{
              display: "flex",
              marginTop: 8,
              fontSize: amount.length > 12 ? 60 : 76,
              letterSpacing: "-0.03em"
            }}
          >
            {amount}
          </div>
        </div>
        <TornEdge down />
      </div>
    </div>,
    { ...OG_SIZE, headers }
  );
}

/** A receipt's zigzag edge: points up, or down under a sheet that hangs. */
function TornEdge({ down = false }: { down?: boolean }) {
  const teeth = down ? 18 : 40;
  const width = teeth * 30;
  const points = Array.from({ length: teeth }, (_, i) =>
    down
      ? `${i * 30},0 ${i * 30 + 15},15 ${i * 30 + 30},0`
      : `${i * 30},15 ${i * 30 + 15},0 ${i * 30 + 30},15`
  ).join(" ");
  return (
    <svg width={width} height={15} viewBox={`0 0 ${width} 15`}>
      <polygon points={points} fill={OG_COLORS.paper} />
    </svg>
  );
}
