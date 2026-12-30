import React from "react";

export interface AtlasLogoProps {
  variant?: "wordmark" | "symbol";
  size?: number;
  className?: string;
}

/**
 * Obsidian Instrument ATLAS mark: Champagne horizon arc + triangulation chord.
 * Zero green, zero cartoon elements.
 */
export function AtlasLogo({ variant = "wordmark", size = 22, className = "" }: AtlasLogoProps) {
  const symbol = (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M5 23C9.5 12 18.5 7.5 27 10.5" stroke="#D8B878" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M5 23L27 23" stroke="#F2EFE8" strokeWidth="1.15" strokeLinecap="round" />
      <circle cx="5" cy="23" r="2" fill="#F2EFE8" />
      <circle cx="16.5" cy="11" r="2.2" fill="#D8B878" />
      <circle cx="27" cy="23" r="2" fill="#8FB4FF" />
    </svg>
  );

  if (variant === "symbol") {
    return (
      <span className={`inline-flex items-center ${className}`} aria-label="ATLAS Horizon">
        {symbol}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {symbol}
      <span
        className="font-display"
        style={{
          color: "#F2EFE8",
          fontWeight: 400,
          letterSpacing: "0.36em",
          fontSize: `${Math.max(13, Math.round(size * 0.72))}px`,
        }}
      >
        ATLAS
      </span>
    </span>
  );
}
