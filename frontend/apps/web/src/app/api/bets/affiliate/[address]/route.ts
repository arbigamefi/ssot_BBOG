import { queryAffiliateBets } from "../../../../../server/betting/bet-lists";
import { serveBets } from "../../../../../server/betting/bets-route";
import { parseAddress, parseLimit } from "../../../../../server/params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request, context: { params: Promise<{ address: string }> }) {
  return serveBets(request, "affiliate", async (params, chainId) =>
    queryAffiliateBets({
      affiliate: parseAddress((await context.params).address, "affiliate"),
      chainId,
      limit: parseLimit(params.get("limit"), 100, 500)
    })
  );
}
