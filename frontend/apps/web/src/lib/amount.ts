// Amounts as they are printed: cut, never rounded up, and split at the point.

export type SignedAmount = { sign: "+" | "−" | ""; whole: string; fraction: string };

/** Text as an amount: "48.6". */
export const figureOf = (text: string): SignedAmount => {
  const [whole = "", fraction = ""] = text.split(".");
  return { sign: "", whole, fraction };
};

/** Fraction digits needed to show `value` exactly. */
export function fractionDigits(value: bigint, decimals: number) {
  const abs = value < 0n ? -value : value;
  let digits = decimals;
  while (digits > 0 && abs % 10n ** BigInt(decimals - digits + 1) === 0n) digits -= 1;
  return digits;
}

/** An amount cut to `digits` decimals (never rounded up), split at the decimal point. */
export function splitAmount(value: bigint, decimals: number, digits: number): SignedAmount {
  const abs = value < 0n ? -value : value;
  const base = 10n ** BigInt(decimals);
  const fraction = (abs % base).toString().padStart(decimals, "0").slice(0, digits);
  return {
    sign: value > 0n ? "+" : value < 0n ? "−" : "",
    whole: (abs / base).toLocaleString("en-US"),
    fraction
  };
}

/** An amount as text, without its sign. */
export function joined(amount: SignedAmount) {
  return amount.fraction ? `${amount.whole}.${amount.fraction}` : amount.whole;
}

/** Two decimals, or every decimal of an amount that two would print as zero. */
export function figureDigits(value: bigint, decimals: number) {
  const two = Math.min(2, decimals);
  const abs = value < 0n ? -value : value;
  return abs < 10n ** BigInt(decimals - two) ? Math.max(two, fractionDigits(value, decimals)) : two;
}

/** An amount exactly, with at least two decimals: `0.000012345678901234` for a fee in wei. */
export function exactAmount(value: bigint, decimals: number) {
  return joined(
    splitAmount(value, decimals, Math.min(decimals, Math.max(2, fractionDigits(value, decimals))))
  );
}
