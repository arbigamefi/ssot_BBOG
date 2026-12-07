import { describe, expect, it } from "vitest";

import {
  InvalidParameterError,
  parseAddress,
  parseBetId,
  parseGameId,
  parseLimit,
  parseReceiptHub
} from "./params";

const ADDRESS = "0x2222222222222222222222222222222222222222";

describe("request parameters", () => {
  it.each([
    [null, 20],
    ["", 20],
    ["0", 20],
    ["-1", 20],
    ["nope", 20],
    ["3.8", 3],
    ["500", 50]
  ])("limits %j to %d", (value, limit) => {
    expect(parseLimit(value, 20, 50)).toBe(limit);
  });

  it("refuses a malformed game id or address", () => {
    const id = `0x${"aB".repeat(32)}`;
    expect(parseGameId(null)).toBeUndefined();
    expect(parseGameId(id)).toBe(id.toLowerCase());
    expect(() => parseGameId("0x1234")).toThrow(InvalidParameterError);
    expect(parseAddress(ADDRESS, "player")).toBe(ADDRESS);
    expect(() => parseAddress("0x1234", "player")).toThrow("player must be a valid address.");
  });

  it("reads a receipt link's bet id and hub", () => {
    expect(parseBetId("007")).toBe("7");
    for (const bad of ["", "-1", "0x10", "1.5", "9".repeat(79)]) expect(parseBetId(bad)).toBeNull();
    expect(parseReceiptHub(undefined)).toBeUndefined();
    expect(parseReceiptHub([])).toBeUndefined();
    expect(parseReceiptHub(ADDRESS)).toBe(ADDRESS);
    expect(parseReceiptHub([ADDRESS])).toBe(ADDRESS);
    expect(parseReceiptHub([ADDRESS, ADDRESS])).toBeNull();
    expect(parseReceiptHub("hub")).toBeNull();
  });
});
