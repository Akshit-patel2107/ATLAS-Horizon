import { describe, expect, it } from "vitest";
import { directionGlyph, formatCompactINR, formatINR, formatIndianGrouping, formatPercentChange } from "@atlas/shared";

describe("Indian number formatting & missing-data honesty", () => {
  it("formats Indian grouping and INR currency cleanly", () => {
    expect(formatIndianGrouping(12500000, 0)).toBe("1,25,00,000");
    expect(formatINR(2845.65)).toBe("₹2,845.65");
    expect(formatCompactINR(128000000)).toBe("₹12.80 Cr");
    expect(formatCompactINR(420000)).toBe("₹4.20 L");
  });

  it("uses U+2212 minus sign for negative percent changes and directional glyphs", () => {
    expect(formatPercentChange(1.42)).toBe("+1.42%");
    expect(formatPercentChange(-0.87)).toBe("\u22120.87%");
    expect(directionGlyph(1.42)).toBe("▲");
    expect(directionGlyph(-0.87)).toBe("▼");
    expect(directionGlyph(0)).toBe("—");
  });

  it("never coerces null, undefined, or NaN to zero", () => {
    expect(formatINR(null)).toBe("Not available");
    expect(formatINR(undefined)).toBe("Not available");
    expect(formatINR(Number.NaN)).toBe("Not available");
    expect(formatPercentChange(null)).toBe("Not available");
  });
});
