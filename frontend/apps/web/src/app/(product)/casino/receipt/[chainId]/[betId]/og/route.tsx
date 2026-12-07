import { getCasinoCashReturned } from "@ssot/bet-index/financials";
import { loadEmbeddedRelease } from "@ssot/ssot/release";

import {
  OG_IMMUTABLE_CACHE_HEADERS,
  OG_NO_STORE_HEADERS,
  renderReceiptCard
} from "../../../../../../og/render";
import { parseStrictRequestChainId } from "../../../../../../../server/chain";
import {
  normalizeBetId,
  normalizeOptionalGameHubAddress,
  queryBetReceipt
} from "../../../../../../../server/betting/recent-bets";
import { formatTokenAmount } from "../../../../../../../features/assets/format";
import {
  mergeHeaders,
  publicReadRateLimit
} from "../../../../../../../server/http/public-read-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RECEIPT_OG_NOT_READY_HEADERS = {
  "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=30",
  "CDN-Cache-Control": "public, s-maxage=5, stale-while-revalidate=30",
  "Cloudflare-CDN-Cache-Control": "public, s-maxage=5, stale-while-revalidate=30",
  "Retry-After": "5"
} as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ betId: string; chainId: string }> }
) {
  const quota = publicReadRateLimit({
    envName: "BETS_RECEIPT_OG_RATE_LIMIT_PER_MINUTE",
    fallback: 120,
    keyPrefix: "bets:receipt:og",
    request
  });
  if (!quota.allowed) {
    return new Response("Too many receipt OG requests. Please retry shortly.", {
      headers: mergeHeaders(OG_NO_STORE_HEADERS, quota.headers),
      status: 429
    });
  }

  const { betId: rawBetId, chainId: rawChainId } = await params;
  const betId = safeNormalizeBetId(rawBetId);
  const chainId = parseStrictRequestChainId(rawChainId);
  const gameHub = safeNormalizeGameHub(new URL(request.url).searchParams.getAll("hub"));
  if (!betId || !chainId || gameHub === null) {
    return new Response("Not a receipt", {
      headers: mergeHeaders(OG_NO_STORE_HEADERS, quota.headers),
      status: 404
    });
  }

  const receipt = await queryBetReceipt({
    betId,
    chainId,
    gameHub
  });
  const row = receipt.row;
  if (!row || getCasinoCashReturned(row) == null) {
    return new Response("Receipt not ready", {
      headers: mergeHeaders(RECEIPT_OG_NOT_READY_HEADERS, quota.headers),
      status: 503
    });
  }

  const releaseResult = loadEmbeddedRelease(chainId);
  const release = releaseResult.ok ? releaseResult.release : undefined;
  const game = release?.gamesMeta?.find(
    (item) => item.gameId.toLowerCase() === row.gameId?.toLowerCase()
  );
  const asset = release?.assets.find(
    (item) => item.address.toLowerCase() === row.asset?.toLowerCase()
  );
  const decimals = asset?.decimals ?? 18;
  const symbol = asset?.symbol ?? "";
  const payout = getCasinoCashReturned(row);
  const stake = bigintFromString(row.stake);
  const net = stake != null && payout != null ? payout - stake : undefined;
  const result =
    row.state === "finalized"
      ? net != null && net >= 0n
        ? "Won"
        : "Settled"
      : row.state === "refunded"
        ? "Refunded"
        : row.state === "voided"
          ? "Stake returned"
          : row.state === "randomReady"
            ? "Randomness ready"
            : "Bet placed";
  // A void leads with the returned stake, as the receipt page does.
  const amount = formatTokenAmount(
    row.state === "voided" ? payout : (net ?? payout ?? stake),
    decimals,
    symbol,
    2
  );
  return renderReceiptCard({
    result,
    amount,
    game: game?.label ?? "Casino",
    betId,
    network: release?.name ?? String(chainId),
    headers: mergeHeaders(OG_IMMUTABLE_CACHE_HEADERS, quota.headers)
  });
}

/** The `hub` parameter: undefined when absent, null when it is not one address. */
function safeNormalizeGameHub(values: string[]) {
  if (values.length === 0) return undefined;
  if (values.length > 1) return null;
  try {
    return normalizeOptionalGameHubAddress(values[0]);
  } catch {
    return null;
  }
}

function safeNormalizeBetId(value: string) {
  try {
    return normalizeBetId(value);
  } catch {
    return undefined;
  }
}

function bigintFromString(value?: string) {
  return value == null || value === "" ? undefined : BigInt(value);
}
