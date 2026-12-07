import type { PlaceBetInput } from "@ssot/ssot";
import type { Address } from "@ssot/ssot/sdk";
import { encodeStakeSpec } from "@ssot/ssot/encoding";

import type { Game } from "./game";
import type { RoomSetup } from "./use-room-setup";

/** The highest house edge a bet may accept. */
const MAX_HOUSE_EDGE_BPS = 500;

/**
 * The bet as the SDK places it, or null while it cannot be placed. The house edge is the one on the
 * slip: the contract refuses the bet if it has gone up since.
 */
export function placeBetInput<Bet>({
  setup,
  game,
  bet,
  perRound,
  rounds,
  houseEdgeBps,
  affiliate
}: {
  setup: RoomSetup;
  game: Game<Bet>;
  bet: Bet;
  perRound: bigint;
  rounds: number;
  houseEdgeBps: number | undefined;
  affiliate?: Address;
}): PlaceBetInput | null {
  if (
    houseEdgeBps === undefined ||
    !Number.isInteger(houseEdgeBps) ||
    houseEdgeBps <= 0 ||
    houseEdgeBps > MAX_HOUSE_EDGE_BPS
  )
    return null;
  if (perRound <= 0n || game.missing?.(bet)) return null;

  return {
    chainId: setup.chainId,
    gameId: setup.meta.gameId,
    poolId: setup.pool.poolId,
    betCount: rounds,
    stake: perRound * BigInt(rounds),
    params: game.encode(bet),
    stakeSpec: encodeStakeSpec({
      amountPerRoll: perRound,
      betCount: rounds,
      stopGain: 0n,
      stopLoss: 0n
    }),
    affiliate,
    maxHouseEdgeBps: houseEdgeBps
  };
}
