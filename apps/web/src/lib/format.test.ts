import { describe, expect, it } from "vitest";
import { formatCompactINR, formatINR, formatIndianGrouping, formatPercentChange } from "@atlas/shared";

describe("Indian number formatting", () => {
  it("formats Indian grouping and INR currency cleanly", () => {
    expect(formatIndianGrouping(12500000, 0)).toBe("1,25,00,000");
    expect(formatINR(2845.65)).toBe("₹2,845.65");
    expect(formatCompactINR(128000000)).toBe("₹12.80 Cr");
    expect(formatCompactINR(420000)).toBe("₹4.20 L");
  });

  it("uses U+2212 minus sign for negative percent changes", () => {
    expect(formatPercentChange(1.42)).toBe("+1.42%");
    expect(formatPercentChange(-0.87)).toBe("\u22120.87%");
  });
});
