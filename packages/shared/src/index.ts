/**
 * Indian & financial formatting utilities.
 * - Tabular Indian grouping (12,34,567)
 * - U+2212 (−) for negative figures
 * - Missing values never coerced to 0
 */

const MINUS = "\u2212";

export function formatIndianGrouping(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Not available";
  const sign = value < 0 ? MINUS : "";
  const abs = Math.abs(value);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  if (intPart.length <= 3) {
    return `${sign}${intPart}${decimals > 0 ? `.${decPart}` : ""}`;
  }
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${sign}${grouped},${lastThree}${decimals > 0 ? `.${decPart}` : ""}`;
}

export function formatINR(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Not available";
  const sign = value < 0 ? MINUS : "";
  return `${sign}₹${formatIndianGrouping(Math.abs(value), decimals)}`;
}

export function formatCompactINR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Not available";
  const sign = value < 0 ? MINUS : "";
  const abs = Math.abs(value);
  if (abs >= 1e7) return `${sign}₹${formatIndianGrouping(abs / 1e7, 2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${formatIndianGrouping(abs / 1e5, 2)} L`;
  return formatINR(value, 2);
}

export function formatPercentChange(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "Not available";
  if (value > 0) return `+${value.toFixed(decimals)}%`;
  if (value < 0) return `${MINUS}${Math.abs(value).toFixed(decimals)}%`;
  return `0.${"0".repeat(decimals)}%`;
}

export const formatInr = formatINR;
export const formatPercent = formatPercentChange;

export function directionGlyph(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "•";
  if (value > 0) return "▲";
  if (value < 0) return "▼";
  return "—";
}

export function formatIST(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "Not available";
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(d) + " IST"
  );
}
