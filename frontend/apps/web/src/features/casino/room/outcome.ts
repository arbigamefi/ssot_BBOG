import type { DomainBet } from "@ssot/ssot";
import { deriveCasinoOutcome, type CasinoOutcome } from "@ssot/ssot/domain";
import type { SSOTGameHubAPI } from "@ssot/ssot/sdk";

export type { CasinoOutcome };

/** A game's own outcome. */
export type OutcomeOf<Kind extends CasinoOutcome["kind"]> = Extract<CasinoOutcome, { kind: Kind }>;

export function outcomeOf<Kind extends CasinoOutcome["kind"]>(
  kind: Kind,
  outcome: CasinoOutcome | null
) {
  return outcome?.kind === kind ? (outcome as OutcomeOf<Kind>) : null;
}

/** What the random number made of a bet, or null while it cannot be read. */
export async function readCasinoOutcome({
  gameHub,
  bet,
  gameSlug
}: {
  gameHub: Pick<SSOTGameHubAPI, "getBetParams" | "getBetRandomWords"> | undefined;
  bet: DomainBet | undefined;
  gameSlug: string | undefined;
}): Promise<CasinoOutcome | null> {
  if (!gameHub || !bet || !gameSlug || (bet.state !== "randomReady" && bet.state !== "finalized"))
    return null;
  try {
    const [params, randomWords] = await Promise.all([
      gameHub.getBetParams(bet.betId),
      gameHub.getBetRandomWords(bet.betId)
    ]);
    return deriveCasinoOutcome({ bet, params, randomWords, gameSlug });
  } catch {
    return null;
  }
}
