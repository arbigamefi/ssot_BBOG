import { RED_NUMBER_SET } from "../room/model";
import type { SpotName } from "./roulette-model";

// Apart from roulette-model.ts, so the receipt page does not load the room's bet encoders.

const OUTSIDE: ReadonlyArray<[name: SpotName, covers: (n: number) => boolean]> = [
  [{ key: "red" }, (n) => RED_NUMBER_SET.has(n)],
  [{ key: "black" }, (n) => !RED_NUMBER_SET.has(n)],
  [{ key: "even" }, (n) => n % 2 === 0],
  [{ key: "odd" }, (n) => n % 2 === 1],
  [{ key: "low" }, (n) => n <= 18],
  [{ key: "high" }, (n) => n > 18],
  ...[1, 2, 3].flatMap(
    (c): Array<[SpotName, (n: number) => boolean]> => [
      [{ key: "dozen", from: c * 12 - 11, to: c * 12 }, (n) => Math.ceil(n / 12) === c],
      [{ key: "column", c }, (n) => (n - 1) % 3 === c - 1]
    ]
  )
];

/** The outside bet that covers exactly these numbers, if there is one. */
export function outsideBet(numbers: readonly number[]): SpotName | undefined {
  const selected = new Set(numbers);
  if (selected.has(0)) return undefined;
  return OUTSIDE.find(([, covers]) => {
    for (let n = 1; n <= 36; n++) if (covers(n) !== selected.has(n)) return false;
    return true;
  })?.[0];
}
