import { getAddress, type Address, type Hex } from "viem";

/** A request parameter the caller got wrong; its message is safe to return. */
export class InvalidParameterError extends Error {}

export function parseLimit(value: string | null, fallback: number, max: number) {
  const parsed = Math.floor(Number(value));
  return parsed > 0 ? Math.min(parsed, max) : fallback;
}

export function parseGameId(value: string | null): Hex | undefined {
  if (!value) return undefined;
  if (!/^0x[a-f0-9]{64}$/i.test(value))
    throw new InvalidParameterError("gameId must be a 32-byte hex string.");
  return value.toLowerCase() as Hex;
}

export function parseAddress(value: string, name: string): Address {
  try {
    return getAddress(value);
  } catch {
    throw new InvalidParameterError(`${name} must be a valid address.`);
  }
}

/** A receipt link's bet id, or null when it is not a uint256. */
export function parseBetId(value: string) {
  return /^\d{1,78}$/.test(value) ? BigInt(value).toString() : null;
}

/** A receipt link's `hub`: undefined when absent, null when it is not one address. */
export function parseReceiptHub(value: string | string[] | undefined): Address | null | undefined {
  const values = value === undefined ? [] : [value].flat();
  if (values.length === 0 || (values.length === 1 && !values[0]?.trim())) return undefined;
  if (values.length > 1) return null;
  try {
    return getAddress(values[0]!.trim());
  } catch {
    return null;
  }
}
