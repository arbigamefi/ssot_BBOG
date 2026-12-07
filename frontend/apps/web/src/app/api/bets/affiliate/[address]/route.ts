import { NextResponse } from "next/server";

import {
  clampAffiliateBetsLimit,
  normalizeAffiliateAddress,
  queryAffiliateBets
} from "../../../../../server/betting/recent-bets";
import {
  mergeHeaders,
  noStoreHeaders,
  publicReadRateLimit,
  rateLimitedJson
} from "../../../../../server/http/public-read-limit";
import { parseRequestChainId } from "../../../../../server/chain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function jsonError(message: string, status = 400, code = "BAD_REQUEST") {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function GET(request: Request, context: { params: Promise<{ address: string }> }) {
  const url = new URL(request.url);
  const chainId = parseRequestChainId(url.searchParams.get("chainId"));
  const quota = publicReadRateLimit({
    envName: "BETS_AFFILIATE_RATE_LIMIT_PER_MINUTE",
    fallback: 120,
    keyPrefix: "bets:affiliate",
    request
  });
  if (!quota.allowed) {
    return rateLimitedJson(
      "Too many affiliate-bets requests. Please retry shortly.",
      quota.headers
    );
  }

  try {
    const params = await context.params;
    const affiliate = normalizeAffiliateAddress(params.address);
    const limit = clampAffiliateBetsLimit(Number(url.searchParams.get("limit") ?? ""));
    const asset = url.searchParams.get("asset") ?? undefined;
    const response = await queryAffiliateBets({ affiliate, asset, chainId, limit });

    return NextResponse.json(response, {
      headers: mergeHeaders(noStoreHeaders(), quota.headers)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to query affiliate bets.";
    if (message.includes("affiliate") || message.includes("asset")) {
      return jsonError(message, 400, "AFFILIATE_BETS_FAILED");
    }

    // Not an empty ledger: the reader would take it for "no referred bets".
    return NextResponse.json(
      { error: { code: "AFFILIATE_BETS_UNAVAILABLE", message: "Referred bets are unavailable." } },
      { status: 503, headers: mergeHeaders(noStoreHeaders(), quota.headers) }
    );
  }
}
