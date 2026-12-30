"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Instrument } from "@atlas/contracts";
import { AtlasLogo } from "@atlas/ui";

export type CanvasIntent =
  | { view: "instrument"; instrumentId: string; label: string }
  | { view: "breadth"; instrumentId?: string; label: string }
  | { view: "radar"; instrumentId?: string; label: string }
  | { view: "derivatives"; instrumentId: string; label: string }
  | { view: "company"; instrumentId: string; label: string }
  | { view: "portfolio"; instrumentId?: string; label: string }
  | { view: "research"; instrumentId: string; label: string }
  | { view: "paper"; instrumentId: string; label: string }
  | { view: "account"; instrumentId?: string; label: string }
  | { view: "ai"; query: string; instrumentId?: string; label: string };

interface BeaconProps {
  instruments: Instrument[];
  currentInstrumentId: string;
  onIntent: (intent: CanvasIntent) => void;
  onNavigateHome?: () => void;
  visible?: boolean;
  defaultOpen?: boolean;
}

interface CommandSuggestion {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  intent?: CanvasIntent;
  action?: () => void;
}

export function Beacon({
  instruments,
  currentInstrumentId,
  onIntent,
  onNavigateHome,
  visible = true,
  defaultOpen = false,
}: BeaconProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const suggestions = useMemo<CommandSuggestion[]>(() => {
    const q = query.trim();
    const low = q.toLowerCase();
    const list: CommandSuggestion[] = [];

    // Direct commands
    const staticCommands: CommandSuggestion[] = [
      {
        id: "cmd-breadth",
        title: "Market Intelligence & Breadth",
        subtitle: "Indices, advances/declines, 11 NIFTY sectors, India VIX & global context",
        tag: "LENS",
        intent: { view: "breadth", instrumentId: currentInstrumentId, label: "Market Breadth & Sectors" },
      },
      {
        id: "cmd-radar",
        title: "Opportunity Radar",
        subtitle: "Nested AND/OR quantitative screening with invalidation conditions",
        tag: "RADAR",
        intent: { view: "radar", instrumentId: currentInstrumentId, label: "Opportunity Radar" },
      },
      {
        id: "cmd-options",
        title: `Derivatives & Option Chain (${currentInstrumentId.split(":").pop()})`,
        subtitle: "OI waterfall, PCR, Max Pain, Black-Scholes Greeks & Strategy Payoff",
        tag: "F&O",
        intent: { view: "derivatives", instrumentId: currentInstrumentId, label: `Options · ${currentInstrumentId.split(":").pop()}` },
      },
      {
        id: "cmd-company",
        title: `Company Intelligence (${currentInstrumentId.split(":").pop()})`,
        subtitle: "Standalone vs Consolidated statements & deterministic financial ratios",
        tag: "FUNDAMENTALS",
        intent: { view: "company", instrumentId: currentInstrumentId, label: `Company · ${currentInstrumentId.split(":").pop()}` },
      },
      {
        id: "cmd-portfolio",
        title: "Portfolio & Risk Intelligence",
        subtitle: "User-isolated holdings, CSV import, sector exposure, HHI concentration",
        tag: "PORTFOLIO",
        intent: { view: "portfolio", instrumentId: currentInstrumentId, label: "Portfolio & Risk" },
      },
      {
        id: "cmd-research",
        title: `Research Lab Backtester (${currentInstrumentId.split(":").pop()})`,
        subtitle: "Causal bar-by-bar strategy engine with Sharpe, Sortino & zero look-ahead",
        tag: "RESEARCH",
        intent: { view: "research", instrumentId: currentInstrumentId, label: `Backtest · ${currentInstrumentId.split(":").pop()}` },
      },
      {
        id: "cmd-paper",
        title: "Paper Trading Desk (SIMULATED)",
        subtitle: "Simulated Market, Limit & Stop-Loss orders — never live execution",
        tag: "SIMULATED",
        intent: { view: "paper", instrumentId: currentInstrumentId, label: "Paper Desk (SIMULATED)" },
      },
      {
        id: "cmd-account",
        title: "Account, Watchlist, Alerts & Broker Connections",
        subtitle: "Sign in, persist watchlists & price alerts, connect private broker tokens",
        tag: "ACCOUNT",
        intent: { view: "account", instrumentId: currentInstrumentId, label: "Account & Connections" },
      },
    ];

    if (onNavigateHome) {
      staticCommands.push({
        id: "cmd-tour",
        title: "Return to Scroll Narrative Tour",
        subtitle: "Re-experience the 7-stage historical NSE tour",
        tag: "TOUR",
        action: onNavigateHome,
      });
    }

    // Instrument matches
    const instMatches = instruments
      .filter((inst) => {
        if (!low) return inst.instrumentType === "IDX" || ["RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK"].includes(inst.symbol);
        return (
          inst.symbol.toLowerCase().includes(low) ||
          inst.name.toLowerCase().includes(low) ||
          inst.instrumentId.toLowerCase().includes(low) ||
          (low.includes("analyse ") && inst.symbol.toLowerCase().includes(low.replace("analyse ", "").trim())) ||
          (low.includes("analyze ") && inst.symbol.toLowerCase().includes(low.replace("analyze ", "").trim())) ||
          (low === "analyse nifty" && inst.symbol === "NIFTY50")
        );
      })
      .slice(0, 6)
      .map<CommandSuggestion>((inst) => ({
        id: `inst-${inst.instrumentId}`,
        title: `${inst.symbol} — ${inst.name}`,
        subtitle: `${inst.exchange} · ${inst.instrumentType}${inst.sector ? ` · ${inst.sector}` : ""}`,
        tag: "CANVAS",
        intent: { view: "instrument", instrumentId: inst.instrumentId, label: inst.symbol },
      }));

    list.push(...instMatches);
    const filteredCmds = !low
      ? staticCommands
      : staticCommands.filter((c) => c.title.toLowerCase().includes(low) || c.subtitle.toLowerCase().includes(low) || c.tag.toLowerCase().includes(low));
    list.push(...filteredCmds);

    if (q.length >= 4) {
      list.push({
        id: "ask-atlas-ai",
        title: `Ask ATLAS AI: "${q}"`,
        subtitle: "Run specialist agents & deterministic backend tools with cited sources",
        tag: "ATLAS AI",
        intent: { view: "ai", query: q, instrumentId: currentInstrumentId, label: `AI · ${q.slice(0, 24)}` },
      });
    }
    return list;
  }, [query, instruments, currentInstrumentId, onNavigateHome]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const executeItem = (item: CommandSuggestion | undefined) => {
    if (!item) return;
    if (item.action) {
      item.action();
    } else if (item.intent) {
      onIntent(item.intent);
    }
    setOpen(false);
    setQuery("");
  };

  if (!visible) return null;

  return (
    <div
      data-testid="atlas-beacon"
      style={{
        position: "fixed",
        bottom: "24px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 60,
        width: open ? "min(680px, calc(100vw - 32px))" : "min(340px, calc(100vw - 32px))",
        transition: "width var(--dur-standard, 320ms) var(--ease-atlas)",
      }}
    >
      {open ? (
        <div
          role="dialog"
          aria-label="ATLAS Beacon Command Surface"
          style={{
            backgroundColor: "var(--surface-white, #FFFFFF)",
            border: "1px solid var(--border, #B9D9CC)",
            borderRadius: "var(--radius-surface, 12px)",
            boxShadow: "var(--shadow-beacon)",
            overflow: "hidden",
          }}
        >
          <div
            className="flex items-center gap-3 px-4 py-3"
            style={{ borderBottom: "1px solid var(--border, #B9D9CC)" }}
          >
            <AtlasLogo variant="symbol" size={18} />
            <input
              ref={inputRef}
              data-testid="beacon-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(suggestions.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  // Quick smart routing for "analyse NIFTY" or exact symbol
                  const low = query.trim().toLowerCase();
                  if (low === "analyse nifty" || low === "analyze nifty") {
                    onIntent({ view: "instrument", instrumentId: "NSE:IDX:NIFTY50", label: "NIFTY50" });
                    setOpen(false);
                    setQuery("");
                    return;
                  }
                  const preferred =
                    suggestions.find((s) => s.id.startsWith("inst-")) && query.trim().split(/\s+/).length <= 2
                      ? suggestions.find((s) => s.id.startsWith("inst-")) || suggestions[activeIndex]
                      : suggestions[activeIndex] || suggestions[0];
                  executeItem(preferred);
                }
              }}
              placeholder="Command, instrument, or question (e.g. analyse NIFTY, radar, Why is the market falling?)…"
              aria-label="ATLAS Beacon command and natural language input"
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: "14px",
              }}
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs px-2 py-1 rounded"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              ESC
            </button>
          </div>
          <div
            role="listbox"
            aria-label="Beacon suggestions"
            style={{ maxHeight: "340px", overflowY: "auto" }}
          >
            {suggestions.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className="w-full text-left px-4 py-2.5 flex items-center justify-between gap-4 transition-colors"
                  style={{
                    backgroundColor: active ? "var(--bg-secondary)" : "transparent",
                    borderBottom: "1px solid rgba(185, 217, 204, 0.35)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "14px", fontWeight: 500, color: "var(--text-primary)" }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-secondary)" }}>{item.subtitle}</div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs shrink-0"
                    style={{
                      backgroundColor: "var(--bg-soft)",
                      color: "var(--text-primary)",
                      fontSize: "12px",
                    }}
                  >
                    {item.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <button
          type="button"
          data-testid="beacon-trigger"
          onClick={() => setOpen(true)}
          aria-label="Open ATLAS Beacon command surface (Ctrl+K or Command+K)"
          className="w-full flex items-center justify-between px-5 py-2.5 rounded-full cursor-pointer"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(8px)",
            border: "1px solid var(--border, #B9D9CC)",
            boxShadow: "var(--shadow-beacon)",
            color: "var(--text-primary)",
            transition: "all var(--dur-micro, 140ms) var(--ease-atlas)",
          }}
        >
          <span className="flex items-center gap-2.5">
            <AtlasLogo variant="symbol" size={16} />
            <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
              Command or ask ATLAS…
            </span>
          </span>
          <span
            className="px-2 py-0.5 rounded text-xs tabular-nums"
            style={{
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
              fontSize: "12px",
            }}
          >
            ⌘K
          </span>
        </button>
      )}
    </div>
  );
}
