/** The house pool's share of the house edge: `HouseEdgeLib.LP_SHARE_BPS`, fixed in the contract. */
const POOL_SHARE_BPS = 5_000n;
const BPS = 10_000n;

/**
 * One bet's house edge, divided as `GameHub` books it: half to the house pool, and from the
 * operator's half the rewards. Without the rates, which the contracts hold, only the half is known.
 */
export function splitHouseEdge(
  stake: bigint,
  edgeBps: number,
  rates?: { playerBps: number; referrerBps: number; secondReferrerBps: number }
) {
  const edge = (stake * BigInt(edgeBps)) / BPS;
  const pool = edge - (edge * (BPS - POOL_SHARE_BPS)) / BPS;
  if (!rates) return { edge, pool, player: undefined, referrer: undefined, operator: undefined };
  const share = (bps: number) => (edge * BigInt(bps)) / BPS;
  const player = share(rates.playerBps);
  const referrer = share(rates.referrerBps) + share(rates.secondReferrerBps);
  return { edge, pool, player, referrer, operator: edge - pool - player - referrer };
}
