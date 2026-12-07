import { describe, expect, it } from "vitest";

import { formatAgo } from "./format";

describe("formatAgo", () => {
  it("uses the largest whole unit", () => {
    expect(formatAgo(12_400, "en")).toBe("12 seconds ago");
    expect(formatAgo(180_000, "en")).toBe("3 minutes ago");
    expect(formatAgo(7_200_000, "en")).toBe("2 hours ago");
  });
});
