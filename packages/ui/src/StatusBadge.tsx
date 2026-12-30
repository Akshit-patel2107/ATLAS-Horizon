import React from "react";
import { formatIST } from "@atlas/shared";

export type DataStatus = "live" | "delayed" | "eod" | "historical" | "sample" | "simulated" | "unavailable";

export interface StatusBadgeProps {
  status: DataStatus;
  stale?: boolean;
  source?: string;
  asOf?: string;
  fetchedAt?: string;
}

const LABELS: Record<DataStatus, string> = {
  live: "LIVE",
  delayed: "DELAYED",
  eod: "EOD",
  historical: "HISTORICAL",
  sample: "SAMPLE",
  simulated: "SIMULATED",
  unavailable: "UNAVAILABLE",
};

export function StatusBadge({ status, stale = false, source, asOf, fetchedAt }: StatusBadgeProps) {
  const normalized = (status?.toLowerCase() || "historical") as DataStatus;
  const label = stale ? `${LABELS[normalized] || "EOD"} · STALE` : LABELS[normalized] || "EOD";

  const color =
    stale || normalized === "delayed" || normalized === "sample"
      ? "#E6A447"
      : normalized === "unavailable"
        ? "#E8786B"
        : normalized === "live" || normalized === "eod"
          ? "#8FB4FF"
          : "#D8B878";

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
        gap: "6px",
        padding: "2px 10px",
        borderRadius: "999px",
        border: `1px solid ${stale ? "#E6A447" : "#252A38"}`,
        backgroundColor: "#11131B",
        color: "#F2EFE8",
        fontSize: "12px",
        fontWeight: 500,
        letterSpacing: "0.06em",
      }}
    >
      <span aria-hidden="true" style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: color }} />
      <span>{label}</span>
    </span>
  );
}
