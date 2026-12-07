import { NextResponse } from "next/server";

import { parseRequestChainId } from "../chain";
import {
  mergeHeaders,
  noStoreHeaders,
  publicReadRateLimit,
  rateLimitedJson
} from "../http/public-read-limit";
import { InvalidParameterError } from "../params";

/**
 * One public list of bets as JSON. A list that cannot be read is an error, not an empty list: the
 * reader would take that for "no bets".
 */
export async function serveBets(
  request: Request,
  list: "recent" | "player" | "affiliate",
  read: (params: URLSearchParams, chainId: number) => Promise<unknown>
) {
  const quota = publicReadRateLimit({
    envName: `BETS_${list.toUpperCase()}_RATE_LIMIT_PER_MINUTE`,
    fallback: 120,
    keyPrefix: `bets:${list}`,
    request
  });
  if (!quota.allowed) return rateLimitedJson(undefined, quota.headers);

  const headers = mergeHeaders(noStoreHeaders(), quota.headers);
  const params = new URL(request.url).searchParams;
  try {
    const body = await read(params, parseRequestChainId(params.get("chainId")));
    return NextResponse.json(body, { headers });
  } catch (error) {
    return error instanceof InvalidParameterError
      ? NextResponse.json(
          { error: { code: "BAD_REQUEST", message: error.message } },
          { status: 400, headers }
        )
      : NextResponse.json(
          { error: { code: "BETS_UNAVAILABLE", message: "Bets are unavailable." } },
          { status: 503, headers }
        );
  }
}
