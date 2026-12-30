import React from "react";
import type { DataType, Freshness } from "@atlas/contracts";
import { formatIST } from "@atlas/shared";

export interface FreshnessBadgeProps {
  dataType: DataType;
  freshness: Freshness;
  source?: string;
  timestamp?: string;
}

const DATA_TYPE_LABEL: Record<DataType, string> = {
  LIVE: "LIVE",
  DELAYED: "DELAYED 15M",
  EOD: "EOD",
  HISTORICAL: "HISTORICAL",
  SIMULATED: "SIMULATED",
};

export function FreshnessBadge({
  dataType,
  freshness,
  source,
  timestamp,
}: FreshnessBadgeProps) {
  const isStale = freshness === "STALE";
  const isSimulated = dataType === "SIMULATED";
  const isLiveFresh = dataType === "LIVE" && freshness === "FRESH";

  const dotColor = isStale
    ? "var(--stale, #E9B94D)"
    : isLiveFresh
      ? "var(--fresh, #398B78)"
      : "var(--unknown, #52645C)";

  const label = isStale ? `${DATA_TYPE_LABEL[dataType]} · STALE` : DATA_TYPE_LABEL[dataType];
  const tooltip = [
    source ? `Source: ${source}` : null,
    timestamp ? `Captured: ${formatIST(timestamp)}` : null,
    `Freshness: ${freshness}`,
    isSimulated ? "Simulated/theoretical data — not exchange execution" : null,
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <span
      title={tooltip}
      data-testid="freshness-badge"
      data-data-type={dataType}
      data-freshness={freshness}
      aria-label={`Data status: ${label}${source ? `, source ${source}` : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        padding: "2px 10px",
        borderRadius: "var(--radius-pill, 999px)",
        border: "1px solid var(--border, #B9D9CC)",
        backgroundColor: "var(--bg-secondary, #EDF4EC)",
        color: "var(--text-primary, #344B45)",
        fontSize: "12px",
        fontWeight: 500,
        letterSpacing: "0.04em",
        lineHeight: 1.5,
        cursor: "help",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "6px",
          height: "6px",
          borderRadius: "50%",
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </span>
  );
}
