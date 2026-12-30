import React from "react";
import { formatIST } from "@atlas/shared";

export type DataStatus =
  | "live"
  | "delayed"
  | "eod"
  | "historical"
  | "sample"
  | "simulated"
  | "unavailable"
  | string;

export interface StatusBadgeProps {
  status: DataStatus;
  label?: string;
  stale?: boolean;
  source?: string;
  asOf?: string;
  fetchedAt?: string;
}

const LABELS: Record<string, string> = {
  live: "LIVE",
  delayed: "DELAYED",
  eod: "EOD",
  historical: "HISTORICAL",
  sample: "SAMPLE",
  simulated: "SIMULATED",
  unavailable: "UNAVAILABLE",
};

export function StatusBadge({ status, label: customLabel, stale = false, source, asOf, fetchedAt }: StatusBadgeProps) {
  const normalized = status?.toLowerCase() || "historical";
  const baseText = customLabel || LABELS[normalized] || String(status || "EOD").toUpperCase();
  const label = stale ? `${baseText} · STALE` : baseText;

  const color =
    stale || normalized === "delayed" || normalized === "sample" || normalized === "partial" || normalized === "simulated"
      ? "#D4A857"
      : normalized === "unavailable"
        ? "#B8796A"
        : normalized === "live" || normalized === "eod" || normalized === "fresh" || normalized === "verified" || normalized === "active"
          ? "#EEEAE4"
          : "#B99C72";

  const title = [
    source ? `Source: ${source}` : null,
    asOf ? `As of: ${formatIST(asOf)}` : null,
    fetchedAt ? `Fetched: ${formatIST(fetchedAt)}` : null,
    stale ? "Warning: feed may be stale" : null,
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <span
      title={title}
      data-testid="status-badge"
      data-status={normalized}
      data-stale={String(stale)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        padding: "1px 7px",
        borderRadius: "2px",
        border: `1px solid ${stale ? "#D4A857" : "#2C2B28"}`,
        backgroundColor: "#151515",
        color: "#EEEAE4",
        fontSize: "12px",
        fontWeight: 500,
        letterSpacing: "0.04em",
      }}
    >
      <span aria-hidden="true" style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: color }} />
      <span>{label}</span>
    </span>
  );
}
