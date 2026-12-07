import { queryPlayerBets } from "../../../../../server/betting/bet-lists";
import { serveBets } from "../../../../../server/betting/bets-route";
import { parseAddress, parseLimit } from "../../../../../server/params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request, context: { params: Promise<{ address: string }> }) {
  return serveBets(request, "player", async (params, chainId) =>
    queryPlayerBets({
      chainId,
      limit: parseLimit(params.get("limit"), 100, 500),
      player: parseAddress((await context.params).address, "player")
    })
  );
}
