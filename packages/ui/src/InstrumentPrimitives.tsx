import React from "react";
import { directionGlyph, formatINR, formatPercentChange } from "@atlas/shared";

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
    primary: { bg: "#D8B878", fg: "#07080D", border: "#D8B878" },
    secondary: { bg: "#11131B", fg: "#F2EFE8", border: "#252A38" },
    ghost: { bg: "transparent", fg: "#9A9FAE", border: "transparent" },
    danger: { bg: "rgba(232, 120, 107, 0.14)", fg: "#E8786B", border: "#E8786B" },
  }[variant];

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-full cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
        border: `1px solid ${palette.border}`,
        padding: size === "sm" ? "4px 12px" : "8px 16px",
        fontSize: size === "sm" ? "12px" : "13px",
        fontWeight: 500,
        transitionDuration: "180ms",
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
  const dirColor = up ? "#8FB4FF" : down ? "#E8786B" : "#9A9FAE";

  return (
    <div
      className="py-2"
      title={tooltip}
      style={{ cursor: onInspectEvidence ? "pointer" : "default" }}
      onClick={onInspectEvidence}
    >
      <div className="flex items-center gap-1.5" style={{ fontSize: "12px", color: "#9A9FAE" }}>
        <span>{label}</span>
        {onInspectEvidence && (
          <span aria-hidden="true" style={{ color: "#D8B878", fontSize: "12px" }}>
            ↗
          </span>
        )}
      </div>
      <div className="flex items-baseline gap-2.5 mt-1 tabular-nums">
        <span style={{ fontSize: "18px", fontWeight: 500, color: "#F2EFE8" }}>{valueText}</span>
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
    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "#9A9FAE", fontSize: "12px" }}>
      <span>Source: {source}</span>
      {asOf && <span className="tabular-nums">· As of {asOf}</span>}
      {note && <span>· {note}</span>}
    </div>
  );
}

export function InstrumentSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 py-4" aria-busy="true" aria-label="Loading market instrument">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-4 rounded"
          style={{
            width: idx === 0 ? "45%" : idx === 1 ? "80%" : "62%",
            backgroundColor: "#171A24",
          }}
        />
      ))}
    </div>
  );
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return (
    <div className="py-10 px-6 rounded-lg" style={{ backgroundColor: "#11131B", border: "1px solid #252A38" }}>
      <h3 className="text-lg m-0" style={{ color: "#F2EFE8" }}>
        {title}
      </h3>
      <p className="text-sm mt-2 mb-0" style={{ color: "#9A9FAE", maxWidth: "52ch" }}>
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
      className="py-4 px-5 rounded-lg flex flex-wrap items-center justify-between gap-4"
      style={{ backgroundColor: "rgba(232, 120, 107, 0.08)", border: "1px solid #E8786B" }}
    >
      <div>
        <div className="text-sm font-medium" style={{ color: "#E8786B" }}>
          Unable to complete request
        </div>
        <div className="text-xs mt-1" style={{ color: "#F2EFE8" }}>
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
      className="flex flex-wrap items-center gap-1 pb-3"
      style={{ borderBottom: "1px solid #252A38" }}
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
            className="px-3.5 py-1.5 rounded-full text-xs cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
            style={{
              backgroundColor: isSelected ? "rgba(216, 184, 120, 0.14)" : "transparent",
              color: isSelected ? "#D8B878" : "#9A9FAE",
              border: `1px solid ${isSelected ? "#D8B878" : "transparent"}`,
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
