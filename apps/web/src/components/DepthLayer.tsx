"use client";

import React from "react";
import type { OptionChainSnapshot } from "@atlas/contracts";
import { FreshnessBadge } from "@atlas/ui";
import { formatIndianGrouping } from "@atlas/shared";

export interface DepthLayerProps {
  chain: OptionChainSnapshot | null;
}

/**
 * Depth Layer (Section 2.1):
 * Renders open interest / liquidity as flowing horizontal density streams,
 * NOT a table. If unavailable, does not render.
 */
export function DepthLayer({ chain }: DepthLayerProps) {
  if (!chain || !chain.strikes || chain.strikes.length === 0) {
    return null;
  }

  const maxOi = Math.max(
    1,
    ...chain.strikes.map((s) => Math.max(s.callOi, s.putOi))
  );

  return (
    <section
      aria-label="Liquidity and open interest density current"
      data-testid="depth-layer"
      className="py-5"
      style={{ borderTop: "1px solid var(--border)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
            Liquidity & Open Interest Current · {chain.expiry}
          </h3>
          <p style={{ fontSize: "12px", color: "var(--text-secondary)", margin: "2px 0 0 0" }}>
            Puts flow left · Calls flow right · PCR(OI) <span className="tabular-nums">{chain.pcrOi}</span> · Max Pain{" "}
            <span className="tabular-nums">₹{formatIndianGrouping(chain.maxPain, 0)}</span>
          </p>
        </div>
        <FreshnessBadge
          dataType={chain.dataType}
          freshness={chain.freshness}
          source={chain.source}
          timestamp={chain.timestampIst}
        />
      </div>

      <div className="space-y-1.5">
        {chain.strikes.slice(2, 13).map((row) => {
          const putPct = Math.round((row.putOi / maxOi) * 100);
          const callPct = Math.round((row.callOi / maxOi) * 100);
          const isAtm = Math.abs(row.strike - chain.spotPrice) < 60;
          return (
            <div
              key={row.strike}
              className="grid items-center gap-3"
              style={{ gridTemplateColumns: "1fr 84px 1fr", fontSize: "12px" }}
            >
              {/* Put stream flowing left from centre */}
              <div className="flex items-center justify-end gap-2">
                <span className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {formatIndianGrouping(row.putOi / 100000, 1)}L
                </span>
                <div
                  className="h-2.5 rounded-l-full"
                  style={{
                    width: `${putPct}%`,
                    maxWidth: "100%",
                    background: "linear-gradient(270deg, rgba(57,139,120,0.65), rgba(57,139,120,0.18))",
                  }}
                />
              </div>

              {/* Strike pivot */}
              <div
                className="text-center tabular-nums py-0.5 rounded"
                style={{
                  fontWeight: isAtm ? 600 : 400,
                  backgroundColor: isAtm ? "var(--bg-soft)" : "transparent",
                  color: "var(--text-primary)",
                }}
              >
                {formatIndianGrouping(row.strike, 0)}
              </div>

              {/* Call stream flowing right from centre */}
              <div className="flex items-center justify-start gap-2">
                <div
                  className="h-2.5 rounded-r-full"
                  style={{
                    width: `${callPct}%`,
                    maxWidth: "100%",
                    background: "linear-gradient(90deg, rgba(217,120,104,0.65), rgba(217,120,104,0.18))",
                  }}
                />
                <span className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {formatIndianGrouping(row.callOi / 100000, 1)}L
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
