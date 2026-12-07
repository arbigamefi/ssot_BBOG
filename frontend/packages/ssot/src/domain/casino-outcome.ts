import { encodePacked, keccak256, stringToHex, type Hex } from "viem";
import {
  decodeBaccaratParams,
  decodeCoinTossParams,
  decodeDiceParams,
  decodeKenoParams,
  decodePlinkoParams,
  decodeRouletteParams,
  decodeSicBoParams,
  decodeSlotsParams,
  type BaccaratSide,
  type DiceDirection,
  type PlinkoRisk,
  type SicBoKind,
  type SlotsProfile
} from "../encoding";
import type { DomainBet } from "./bet";
import {
  BACCARAT_FACTORS,
  FACTOR_ONE,
  kenoFactor,
  PLINKO_FACTORS,
  sicBoFactor,
  slotsMultiple
} from "./payout-factors";

// A bet's result worked out here from its random number, round by round, as its Solidity module
// does. The table shows it before GameHub has settled; amounts on a receipt come from the chain.

type Roll<T> = { value: T; won: boolean };

interface Financials {
  payoutGross: bigint;
  payoutNet: bigint;
  refundAmount: bigint;
  feeOnPayout: bigint;
  playerOwed: bigint;
  netResult: bigint;
}

type Face = "HEADS" | "TAILS";
type Three = [number, number, number];

interface PlinkoRoll {
  bucket: number;
  path: Array<"L" | "R">;
  factorBps: number;
  won: boolean;
}

interface SlotsRoll {
  symbols: Three;
  multiplier: 0 | 2 | 16 | 64;
  won: boolean;
  jackpot: boolean;
}

interface BaccaratHand {
  /** Each card's points: ace 1, 2 to 9 at face value, 10 and pictures 0. */
  playerCards: number[];
  bankerCards: number[];
  /** Each card's rank as drawn, rank % 13: 0 ace, 1 to 8 for 2 to 9, 9 ten, 10 jack, 11 queen, 12 king. */
  playerRanks: number[];
  bankerRanks: number[];
  playerTotal: number;
  bankerTotal: number;
  outcome: BaccaratSide;
}

interface SicBoRoll {
  dice: Three;
  total: number;
  triple: boolean;
  faceCount: number;
  factorBps: number;
  won: boolean;
}

export type CasinoOutcome = Financials &
  (
    | { kind: "dice"; direction: DiceDirection; target: number; rolls: Roll<number>[] }
    | { kind: "coin-toss"; chosen: Face; rolls: Roll<Face>[] }
    | { kind: "roulette"; selectedNumbers: number[]; rolls: Roll<number>[] }
    | {
        kind: "keno";
        pickedNumbers: number[];
        draws: Array<{ numbers: number[]; hits: number; won: boolean }>;
      }
    | { kind: "plinko"; risk: PlinkoRisk; rolls: PlinkoRoll[] }
    | { kind: "slots"; profile: SlotsProfile; rolls: SlotsRoll[] }
    | {
        kind: "baccarat";
        side: BaccaratSide;
        rolls: Array<BaccaratHand & { factorBps: number; won: boolean }>;
      }
    | { kind: "sic-bo"; betKind: SicBoKind; betValue: number; rolls: SicBoRoll[] }
  );

type Bet = Pick<
  DomainBet,
  "betId" | "stake" | "amountPerRoll" | "betCount" | "stopGain" | "stopLoss" | "houseEdgeBps"
>;

type Game = (bet: Bet, params: Hex, seed: bigint) => CasinoOutcome | null;

const GAMES: Partial<Record<string, Game>> = {
  dice(bet, params, seed) {
    const { direction, target } = decodeDiceParams(params);
    const wins = BigInt(direction === "over" ? 100 - target : target);
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, random }) => {
      const value = Number(random() % 100n) + 1;
      const won = direction === "over" ? value > target : value <= target;
      return { roll: { value, won }, payout: won ? (stake * 100n) / wins : 0n };
    });
    return { kind: "dice", direction, target, rolls: rounds, ...financials };
  },

  "coin-toss"(bet, params, seed) {
    const chosen: Face = decodeCoinTossParams(params).face ? "TAILS" : "HEADS";
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, random }) => {
      const value: Face = random() % 2n === 1n ? "TAILS" : "HEADS";
      const won = value === chosen;
      return { roll: { value, won }, payout: won ? 2n * stake : 0n };
    });
    return { kind: "coin-toss", chosen, rolls: rounds, ...financials };
  },

  roulette(bet, params, seed) {
    const mask = rouletteMask(params);
    const selectedNumbers = numbersIn(mask, 37);
    if (selectedNumbers.length === 0) return null;
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, random }) => {
      const value = Number(random() % 37n);
      const won = selectedNumbers.includes(value);
      const payout = won ? (stake * 37n) / BigInt(selectedNumbers.length) : 0n;
      return { roll: { value, won }, payout };
    });
    return { kind: "roulette", selectedNumbers, rolls: rounds, ...financials };
  },

  keno(bet, params, seed) {
    const pickedNumbers = numbersIn(decodeKenoParams(params).mask, 15).map((n) => n + 1);
    if (pickedNumbers.length === 0) return null;
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, randomAt }) => {
      const numbers = kenoDraw(randomAt);
      const hits = numbers.filter((n) => pickedNumbers.includes(n)).length;
      const factor = kenoFactor(pickedNumbers.length, hits);
      return { roll: { numbers, hits, won: factor > 0 }, payout: pay(stake, factor) };
    });
    return { kind: "keno", pickedNumbers, draws: rounds, ...financials };
  },

  plinko(bet, params, seed) {
    const { risk } = decodePlinkoParams(params);
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, randomAt }) => {
      const path = Array.from({ length: 8 }, (_, row) =>
        (randomAt(row) & 1n) === 1n ? ("R" as const) : ("L" as const)
      );
      const bucket = path.filter((turn) => turn === "R").length;
      const factorBps = PLINKO_FACTORS[risk][bucket] ?? 0;
      return {
        roll: { bucket, path, factorBps, won: factorBps > FACTOR_ONE },
        payout: pay(stake, factorBps)
      };
    });
    return { kind: "plinko", risk, rolls: rounds, ...financials };
  },

  slots(bet, params, seed) {
    const { profile } = decodeSlotsParams(params);
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, randomAt }) => {
      const symbols = three((reel) => Number(randomAt(reel) % 8n));
      const multiplier = slotsMultiple(symbols);
      return {
        roll: { symbols, multiplier, won: multiplier > 0, jackpot: multiplier === 64 },
        payout: stake * BigInt(multiplier)
      };
    });
    return { kind: "slots", profile, rolls: rounds, ...financials };
  },

  baccarat(bet, params, seed) {
    const { side } = decodeBaccaratParams(params);
    const factorBps = BACCARAT_FACTORS[side];
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, randomAt }) => {
      const hand = dealBaccarat((card) => Number(randomAt(card) % 13n));
      const won = hand.outcome === side;
      return { roll: { ...hand, factorBps, won }, payout: won ? pay(stake, factorBps) : 0n };
    });
    return { kind: "baccarat", side, rolls: rounds, ...financials };
  },

  "sic-bo"(bet, params, seed) {
    const { kind, value } = decodeSicBoParams(params);
    const { rounds, ...financials } = playRounds(bet, seed, ({ stake, randomAt }) => {
      const dice = three((die) => Number(randomAt(die) % 6n) + 1);
      const [a, b, c] = dice;
      const factorBps = sicBoFactor(kind, value, dice);
      return {
        roll: {
          dice,
          total: a + b + c,
          triple: a === b && b === c,
          faceCount: dice.filter((die) => die === value).length,
          factorBps,
          won: factorBps > 0
        },
        payout: pay(stake, factorBps)
      };
    });
    return { kind: "sic-bo", betKind: kind, betValue: value, rolls: rounds, ...financials };
  }
};

export function deriveCasinoOutcome({
  bet,
  params,
  randomWords,
  gameSlug
}: {
  bet: Bet;
  params: Hex;
  randomWords: readonly bigint[];
  gameSlug: string;
}): CasinoOutcome | null {
  const seed = randomWords[0];
  if (seed == null || bet.betCount <= 0 || bet.amountPerRoll <= 0n) return null;
  return GAMES[gameSlug]?.(bet, params, seed) ?? null;
}

// ——— Rounds ———

interface Round {
  /** This round's stake. */
  stake: bigint;
  /** The round's random number. */
  random: () => bigint;
  /** Its `draw`-th, for a game that draws several. */
  randomAt: (draw: number) => bigint;
}

/** Plays a bet's rounds until a limit stops it; the stake of rounds not played is returned. */
function playRounds<Result>(
  bet: Bet,
  seed: bigint,
  play: (round: Round) => { roll: Result; payout: bigint }
): Financials & { rounds: Result[] } {
  const rounds: Result[] = [];
  let used = 0n;
  let payoutGross = 0n;
  for (let index = 0; index < bet.betCount; index += 1) {
    const { roll, payout } = play({
      stake: bet.amountPerRoll,
      random: () => randomNumber([bet.betId, BigInt(index), seed]),
      randomAt: (draw) => randomNumber([bet.betId, BigInt(index), BigInt(draw), seed])
    });
    rounds.push(roll);
    used += bet.amountPerRoll;
    payoutGross += payout;
    if (reachesLimit(bet, payoutGross - used)) break;
  }
  const feeOnPayout = (payoutGross * BigInt(bet.houseEdgeBps)) / 10_000n;
  const payoutNet = payoutGross - feeOnPayout;
  const refundAmount = bet.stake - used;
  const playerOwed = payoutNet + refundAmount;
  return {
    rounds,
    payoutGross,
    payoutNet,
    refundAmount,
    feeOnPayout,
    playerOwed,
    netResult: playerOwed - bet.stake
  };
}

function reachesLimit({ stopGain, stopLoss }: Bet, gain: bigint) {
  return (stopGain > 0n && gain >= stopGain) || (stopLoss > 0n && -gain >= stopLoss);
}

const RNG_DOMAIN = stringToHex("SSOT_RNG_V1");

function randomNumber(values: bigint[]) {
  return BigInt(
    keccak256(encodePacked(["bytes", ...values.map(() => "uint256")], [RNG_DOMAIN, ...values]))
  );
}

function pay(stake: bigint, factor: number) {
  return (stake * BigInt(factor)) / BigInt(FACTOR_ONE);
}

function three(draw: (index: number) => number): Three {
  return [draw(0), draw(1), draw(2)];
}

// ——— Games ———

/** Five of fifteen, without putting any back: the module's partial shuffle. */
function kenoDraw(randomAt: Round["randomAt"]): number[] {
  const pool = Array.from({ length: 15 }, (_, index) => index + 1);
  const drawn: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const at = i + Number(randomAt(i) % BigInt(15 - i));
    drawn.push(pool[at]!);
    pool[at] = pool[i]!;
  }
  return drawn.sort((a, b) => a - b);
}

const points = (rank: number) => (rank <= 8 ? rank + 1 : 0);
const handTotal = (ranks: readonly number[]) =>
  ranks.reduce((sum, rank) => sum + points(rank), 0) % 10;

function dealBaccarat(rank: (card: number) => number): BaccaratHand {
  const playerRanks = [rank(0), rank(2)];
  const bankerRanks = [rank(1), rank(3)];
  const natural = handTotal(playerRanks) >= 8 || handTotal(bankerRanks) >= 8;
  if (!natural) {
    let playerThird: number | undefined;
    if (handTotal(playerRanks) <= 5) {
      const card = rank(4);
      playerRanks.push(card);
      playerThird = points(card);
    }
    if (bankerDraws(handTotal(bankerRanks), playerThird)) bankerRanks.push(rank(5));
  }
  const playerTotal = handTotal(playerRanks);
  const bankerTotal = handTotal(bankerRanks);
  return {
    playerCards: playerRanks.map(points),
    bankerCards: bankerRanks.map(points),
    playerRanks,
    bankerRanks,
    playerTotal,
    bankerTotal,
    outcome: playerTotal > bankerTotal ? "player" : bankerTotal > playerTotal ? "banker" : "tie"
  };
}

/** The third-card rule; `playerThird` is the points of Player's third card, if one was drawn. */
function bankerDraws(total: number, playerThird: number | undefined) {
  if (playerThird == null) return total <= 5;
  if (total <= 2) return true;
  if (total === 3) return playerThird !== 8;
  if (total === 4) return playerThird >= 2 && playerThird <= 7;
  if (total === 5) return playerThird >= 4 && playerThird <= 7;
  if (total === 6) return playerThird === 6 || playerThird === 7;
  return false;
}

const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

/** The numbers a roulette bet covers, as bits. */
function rouletteMask(params: Hex): bigint {
  const bet = decodeRouletteParams(params);
  switch (bet.kind) {
    case "bitmask":
      return bet.mask;
    case "straight":
      return maskOf([bet.number]);
    case "dozen":
      return maskOf(range(bet.dozen * 12 - 11, bet.dozen * 12));
    case "column":
      return maskOf(range(bet.column, 36, 3));
    case "red":
      return maskOf(RED);
    case "black":
      return maskOf(range(1, 36)) & ~maskOf(RED);
    case "odd":
      return maskOf(range(1, 36, 2));
    case "even":
      return maskOf(range(2, 36, 2));
    case "low":
      return maskOf(range(1, 18));
    case "high":
      return maskOf(range(19, 36));
    case "split":
      return maskOf([bet.first, bet.second]);
    case "street":
      return maskOf(range(bet.start, bet.start + 2));
    case "corner":
      return maskOf([bet.start, bet.start + 1, bet.start + 3, bet.start + 4]);
    case "sixLine":
      return maskOf(range(bet.start, bet.start + 5));
    default:
      return 0n;
  }
}

function range(from: number, to: number, step = 1) {
  return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
}

function maskOf(numbers: readonly number[]) {
  return numbers.reduce((mask, n) => mask | (1n << BigInt(n)), 0n);
}

function numbersIn(mask: bigint, count: number) {
  return range(0, count - 1).filter((n) => (mask & (1n << BigInt(n))) !== 0n);
}
