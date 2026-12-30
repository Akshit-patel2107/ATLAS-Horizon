import React from "react";
import { AtlasLogo } from "./AtlasLogo";

export interface NarrativeLoaderProps {
  message: string;
}

/**
 * Typographic narrative loading indicator ("Fetching NIFTY 50 · 09:32:14 IST"),
 * never a generic spinner.
 */
export function NarrativeLoader({ message }: NarrativeLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-3 px-4 py-2 rounded-full"
      style={{
        backgroundColor: "var(--bg-secondary, #EDF4EC)",
        border: "1px solid var(--border, #B9D9CC)",
        color: "var(--text-secondary, #52645C)",
        fontSize: "13px",
      }}
    >
      <AtlasLogo variant="loading" size={16} />
      <span className="tabular-nums">{message}</span>
    </div>
  );
}
