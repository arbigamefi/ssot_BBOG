export type Celebration = {
  /** The net result, above zero. */
  net: bigint;
  /** Chips paid onto the bet: more for a bigger multiple of the stake. */
  chips: 2 | 3 | 5 | 7;
  /** 10x or more: the net amount pulses and the lamp warms further. */
  big: boolean;
};

/**
 * How the table pays a result (docs/design/02-voice-and-copy.md §11): only a net win, in proportion
 * to what came back over the stake. A loss, a push or a payout below the stake gets nothing.
 */
export function celebrate(outcome: { netResult: bigint; playerOwed: bigint }): Celebration | null {
  const { netResult: net, playerOwed: back } = outcome;
  if (net <= 0n) return null;
  const stake = back - net;
  const chips =
    stake <= 0n || back >= 10n * stake ? 7 : back >= 5n * stake ? 5 : back >= 2n * stake ? 3 : 2;
  return { net, chips, big: chips === 7 };
}
