import React from "react";
import { directionGlyph, formatPercentChange } from "@atlas/shared";

export interface InstrumentButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
}

export function InstrumentButton({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  children,
  className = "",
  style,
  ...rest
}: InstrumentButtonProps) {
  const palette = {
    primary: { bg: "#EEEAE4", fg: "#0D0D0D", border: "#EEEAE4" },
    secondary: { bg: "#151515", fg: "#EEEAE4", border: "#2C2B28" },
    ghost: { bg: "transparent", fg: "#8A8782", border: "transparent" },
    danger: { bg: "rgba(184, 121, 106, 0.14)", fg: "#B8796A", border: "#B8796A" },
  }[variant];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[3px] cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
        border: `1px solid ${palette.border}`,
        padding: size === "sm" ? "3px 10px" : "5px 12px",
        fontSize: "13px",
        fontWeight: 500,
        transitionDuration: "150ms",
        ...style,
      }}
      {...rest}
    >
      {loading ? "Working…" : children}
    </button>
  );
}

export interface MetricWithChangeProps {
  label: string;
  valueText: string;
  changePct?: number | null;
  tooltip?: string;
  onInspectEvidence?: () => void;
}

export function MetricWithChange({ label, valueText, changePct, tooltip, onInspectEvidence }: MetricWithChangeProps) {
  const hasChange = changePct !== undefined && changePct !== null && Number.isFinite(changePct);
  const up = hasChange && (changePct as number) > 0;
  const down = hasChange && (changePct as number) < 0;
  const dirColor = up ? "#EEEAE4" : down ? "#B8796A" : "#8A8782";

  return (
    <div
      className="py-2"
      title={tooltip}
      style={{ cursor: onInspectEvidence ? "pointer" : "default" }}
      onClick={onInspectEvidence}
    >
      <div className="flex items-center gap-1.5" style={{ fontSize: "12px", color: "#8A8782" }}>
        <span>{label}</span>
        {onInspectEvidence && (
          <span aria-hidden="true" style={{ color: "#B99C72", fontSize: "12px" }}>
            ↗
          </span>
        )}
      </div>
      <div className="flex items-baseline gap-2.5 mt-1 tabular-nums">
        <span style={{ fontSize: "18px", fontWeight: 500, color: "#EEEAE4" }}>{valueText}</span>
        {hasChange && (
          <span style={{ fontSize: "13px", fontWeight: 500, color: dirColor }}>
            {directionGlyph(changePct)} {formatPercentChange(changePct)}
          </span>
        )}
      </div>
    </div>
  );
}

export function SourceLine({ source, asOf, note }: { source: string; asOf?: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "#8A8782", fontSize: "12px" }}>
      <span>Source: {source}</span>
      {asOf && <span className="tabular-nums">· As of {asOf}</span>}
      {note && <span>· {note}</span>}
    </div>
  );
}

// Section 6: "Loading (particles gather into the shape of the content)"
export function InstrumentSkeleton({ lines = 3 }: { lines?: number }) {
  const cols = 18;
  return (
    <div className="space-y-3 py-4 border border-[#2C2B28] bg-[#151515] px-4 rounded-[3px]" aria-busy="true" aria-label="Gathering market evidence">
      <div className="text-[12px] font-mono text-[#B99C72]">Gathering verified records…</div>
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, r) => (
          <div key={r} className="flex items-center gap-1.5">
            {Array.from({ length: r === 0 ? 10 : r % 2 === 1 ? cols : 14 }).map((__, c) => (
              <span
                key={c}
                aria-hidden="true"
                className="atlas-particle-dot inline-block h-[4px] w-[4px]"
                style={{
                  backgroundColor: (r + c) % 5 === 0 ? "#B99C72" : "#EEEAE4",
                  animationDelay: `${((r * 7 + c * 3) % 12) * 85}ms`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return (
    <div className="py-8 px-5 rounded-[3px]" style={{ backgroundColor: "#151515", border: "1px solid #2C2B28" }}>
      <h3 className="text-lg m-0 font-display" style={{ color: "#EEEAE4" }}>
        {title}
      </h3>
      <p className="text-sm mt-2 mb-0" style={{ color: "#8A8782", maxWidth: "56ch" }}>
        {detail}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="py-4 px-5 rounded-[3px] flex flex-wrap items-center justify-between gap-4"
      style={{ backgroundColor: "rgba(184, 121, 106, 0.08)", border: "1px solid #B8796A" }}
    >
      <div>
        <div className="text-sm font-medium" style={{ color: "#B8796A" }}>
          Unable to complete request
        </div>
        <div className="text-xs mt-1" style={{ color: "#EEEAE4" }}>
          {message}
        </div>
      </div>
      {onRetry && (
        <InstrumentButton variant="danger" size="sm" onClick={onRetry}>
          Retry
        </InstrumentButton>
      )}
    </div>
  );
}

export function LensSwitcher<T extends string>({
  lenses,
  active,
  onChange,
}: {
  lenses: { id: T; label: string; disabled?: boolean }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Context Lenses"
      className="flex flex-wrap items-center gap-1 pb-2.5"
      style={{ borderBottom: "1px solid #2C2B28" }}
    >
      {lenses.map((l) => {
        const isSelected = l.id === active;
        return (
          <button
            key={l.id}
            role="tab"
            type="button"
            disabled={l.disabled}
            aria-selected={isSelected}
            onClick={() => onChange(l.id)}
            className="px-3 py-1 rounded-[3px] text-[13px] cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: isSelected ? "rgba(185, 156, 114, 0.16)" : "transparent",
              color: isSelected ? "#B99C72" : "#8A8782",
              border: `1px solid ${isSelected ? "#B99C72" : "transparent"}`,
              fontSize: "13px",
              fontWeight: isSelected ? 500 : 400,
            }}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}
