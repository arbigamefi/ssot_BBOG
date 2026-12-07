// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line no-restricted-imports -- Local Anvil uses Solidity modules to check what a bet can pay; production UI uses the SDK.
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  http,
  type Abi,
  type Hex
} from "viem";

import { baccarat } from "./baccarat/baccarat-game";
import { coinToss } from "./coin-toss/coin-game";
import { dice } from "./dice/dice-game";
import { keno } from "./keno/keno-game";
import type { Ratio } from "./payout";
import { plinko } from "./plinko/plinko-game";
import type { Game } from "./room/game";
import { roulette } from "./roulette/roulette-game";
import { ROULETTE_SPOTS } from "./roulette/roulette-rules";
import { sicBo } from "./sic-bo/sicbo-game";
import { ROWS } from "./sic-bo/sicbo-rules";
import { slots } from "./slots/slots-game";

// Explicitly opt in to an owned local Anvil. No compilation, remote calls, or production broadcasts.
const rpc = process.env.MODULE_ORACLE_RPC;
if (rpc && (new URL(rpc).hostname !== "127.0.0.1" || new URL(rpc).protocol !== "http:"))
  throw new Error("MODULE_ORACLE_RPC must use isolated local Anvil");
const artifactDir = process.env.MODULE_ORACLE_ARTIFACTS;

type Case = { params: Hex; maxPayout: Ratio };

function cases<Bet>(game: Game<Bet>, bets: NoInfer<Bet>[]): Case[] {
  return bets.map((bet) => ({ params: game.encode(bet), maxPayout: game.maxPayout(bet)! }));
}

/** 1 to `length`. */
const count = (length: number) => Array.from({ length }, (_, i) => i + 1);

const modules: Array<[string, Case[]]> = [
  [
    "DiceModule",
    cases(
      dice,
      (["under", "over"] as const).flatMap((direction) =>
        count(99).map((line) => ({ direction, line }))
      )
    )
  ],
  ["CoinTossModule", cases(coinToss, ["HEADS", "TAILS"])],
  [
    "RouletteModule",
    cases(roulette, [
      ...ROULETTE_SPOTS.map((spot) => [spot.key]),
      ...count(36).map((numbers) => count(numbers).map((n) => String(n - 1)))
    ])
  ],
  ["KenoModule", cases(keno, count(5).map(count))],
  ["PlinkoModule", cases(plinko, ["low", "medium", "high"])],
  ["SlotsModule", cases(slots, [null])],
  ["BaccaratModule", cases(baccarat, ["player", "banker", "tie"])],
  [
    "SicBoModule",
    cases(
      sicBo,
      ROWS.flatMap((row) => row.areas)
    )
  ]
];

describe.skipIf(!rpc)("what each game can pay, against its Solidity module", () => {
  it.each(modules)(
    "%s agrees on every kind of bet, at stakes that do not divide evenly",
    async (name, bets) => {
      if (!artifactDir) throw new Error("MODULE_ORACLE_ARTIFACTS required for frozen artifacts");
      const compiled = JSON.parse(readFileSync(`${artifactDir}/${name}.json`, "utf8")) as {
        abi: Abi;
        bytecode: { object: Hex };
        metadata: string;
      };
      const metadata =
        typeof compiled.metadata === "string" ? JSON.parse(compiled.metadata) : compiled.metadata;
      expect(metadata.compiler.version).toMatch(/^0\.8\.37\+/);
      const chain = defineChain({
        id: 84532,
        name: "Module oracle Anvil",
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [rpc!] } }
      });
      const transport = http(rpc!);
      const pub = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 10 });
      const wallet = createWalletClient({ chain, transport });
      const evm = createTestClient({ chain, transport, mode: "anvil" });
      expect(await evm.getAutomine()).toBe(true);
      expect(await pub.getChainId()).toBe(84532);
      const [account] = await wallet.getAddresses();
      const hash = await wallet.deployContract({
        account: account!,
        abi: compiled.abi,
        bytecode: compiled.bytecode.object
      });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      expect(receipt.status).toBe("success");
      if (!receipt.contractAddress) throw new Error("Missing module deployment");
      let checked = 0;
      for (const { params, maxPayout } of bets) {
        // Off-grid amounts force integer floor differences; count 25 is the admitted cap.
        for (const amountPerRoll of [10_001n, 8_174_311_939n])
          for (const betCount of [1, 25]) {
            const spec = { amountPerRoll, betCount, stopGain: 0n, stopLoss: 0n };
            const actual = await pub.readContract({
              address: receipt.contractAddress,
              abi: compiled.abi,
              functionName: "maxPayout",
              args: [params, spec]
            });
            const stake = amountPerRoll * BigInt(betCount);
            expect(actual, params).toBe((stake * maxPayout.numerator) / maxPayout.denominator);
            checked++;
          }
      }
      console.info(`${name}: ${bets.length} bets, ${checked} on-chain maxPayout comparisons`);
    },
    60_000
  );
});
