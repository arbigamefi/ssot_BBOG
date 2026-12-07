import { queryRecentBets } from "../../../../server/betting/bet-lists";
import { serveBets } from "../../../../server/betting/bets-route";
import { parseGameId, parseLimit } from "../../../../server/params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return serveBets(request, "recent", async (params, chainId) =>
    queryRecentBets({
      chainId,
      gameId: parseGameId(params.get("gameId")),
      limit: parseLimit(params.get("limit"), 20, 50)
    })
  );
}
