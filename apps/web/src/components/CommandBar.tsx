"use client";

import React, { useEffect, useState } from "react";
import { Command } from "cmdk";
import { StatusBadge } from "@atlas/ui";
import { atlasApi, type SearchInstrumentItem } from "@/lib/api";
import { useAtlasStore, type FocusStageKind } from "@/lib/store";

const STAGE_ACTIONS: { id: FocusStageKind; label: string; hint: string; shortcut: string }[] = [
  { id: "today", label: "Market Today & Regime", hint: "NIFTY 50, BSE Sensex, Sector RS, Breadth, India VIX", shortcut: "1" },
  { id: "universe", label: "Universe Explorer", hint: "Search 6,700 NSE/BSE instruments + sector breakdown", shortcut: "2" },
  { id: "company", label: "Company Lens", hint: "Price, Business, Corporate Events, Derivatives, Risk", shortcut: "3" },
  { id: "radar", label: "Opportunity Radar", hint: "Multi-condition quantitative scanner over Delivery & RS", shortcut: "4" },
  { id: "derivatives", label: "Derivatives & Payoff Lab", hint: "NSE F&O Bhavcopy chain, Max Pain, Black-Scholes Greeks", shortcut: "5" },
  { id: "portfolio", label: "Portfolio & XIRR", hint: "Holdings, sector concentration, CSV mapper, XIRR", shortcut: "6" },
  { id: "replay", label: "Historical Market Replay", hint: "Strict look-ahead-free bar-by-bar stepping", shortcut: "7" },
  { id: "research", label: "Research Lab & Backtesting", hint: "Causal EMA/RSI/Breakout backtest with statutory costs", shortcut: "8" },
  { id: "paper", label: "Paper Trading Desk", hint: "Simulated order book & execution (explicitly SIMULATED)", shortcut: "9" },
  { id: "intelligence", label: "ATLAS AI & AMFI / News", hint: "Evidence-grounded Q&A, AMFI NAVs, Mint & RBI feeds", shortcut: "0" },
  { id: "settings", label: "Data Health, Auth & Modes", hint: "Bhavcopy ingestion, Public/Personal lock, Recovery", shortcut: "S" },
];

export function CommandBar({ onAskAi }: { onAskAi: (q: string) => void }) {
  const {
    commandOpen,
    setCommandOpen,
    setStage,
    depth,
    setDepth,
    publicMode,
    setPublicMode,
    compareMode,
    toggleCompareMode,
  } = useAtlasStore();

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchInstrumentItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(!commandOpen);
      }
      if (e.key === "Escape" && commandOpen) {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, setCommandOpen]);

  useEffect(() => {
    if (!commandOpen || publicMode) {
      setResults([]);
      return;
    }
    const q = query.trim();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await atlasApi.search(q || "RELIANCE", 12);
        setResults(res);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 120);
    return () => clearTimeout(t);
  }, [query, commandOpen, publicMode]);

  if (!commandOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#07080D]/80 px-4 pt-16 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="ATLAS Command Bar"
      data-testid="command-palette-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCommandOpen(false);
      }}
    >
      <div className="cmdk-root w-full max-w-2xl overflow-hidden rounded-[8px] border border-[#252A38] bg-[#11131B] shadow-[0_18px_50px_rgba(0,0,0,0.65)]">
        <Command shouldFilter={false}>
          <div className="flex items-center gap-3 border-b border-[#252A38] px-4 py-3">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-[#D8B878]">⌘K</span>
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search ISIN, NSE symbol, BSE scrip code, stage, or ask ATLAS AI..."
              className="w-full bg-transparent text-sm text-[#F2EFE8] placeholder:text-[#9A9FAE]"
              data-testid="command-palette-input"
            />
            <button
              type="button"
              onClick={() => setCommandOpen(false)}
              className="rounded-[4px] border border-[#252A38] px-2 py-0.5 font-mono text-[11px] text-[#9A9FAE] hover:text-[#F2EFE8]"
            >
              ESC
            </button>
          </div>

          <Command.List className="max-h-[420px] overflow-y-auto p-2 text-sm">
            {query.trim().length > 2 && (
              <Command.Group heading="Ask ATLAS Evidence Engine" className="px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">
                <Command.Item
                  value={`ai:${query}`}
                  onSelect={() => {
                    const q = query.trim();
                    setCommandOpen(false);
                    onAskAi(q);
                  }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-[6px] border border-[#D8B878]/30 bg-[#171A24] px-3 py-2 text-[#F2EFE8]"
                >
                  <span>Ask ATLAS AI: &ldquo;{query.trim()}&rdquo;</span>
                  <span className="font-mono text-[11px] text-[#D8B878]">Enter ↵</span>
                </Command.Item>
              </Command.Group>
            )}

            <Command.Group heading={searching ? "Searching Security Master..." : "Instruments (ISIN · NSE · BSE)"} className="px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">
              {publicMode && (
                <div className="px-2 py-2 text-xs text-[#E6A447]">
                  Public Mode active — NSE/BSE search paused until licensed feed or Personal Mode selected.
                </div>
              )}
              {!publicMode &&
                results.map((item) => (
                  <Command.Item
                    key={item.isin}
                    value={item.isin}
                    onSelect={() => {
                      setStage("company", item.isin, `${item.symbol} (${item.isin})`);
                      setCommandOpen(false);
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2 text-[#F2EFE8] hover:bg-[#171A24]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-medium text-[#D8B878]">{item.symbol}</span>
                      <span className="text-xs text-[#F2EFE8]">{item.name}</span>
                      {item.hasFno && <StatusBadge status="ACTIVE" label="F&O" />}
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#9A9FAE]">
                      <span>{item.segment}</span>
                      <span>{item.bseCode ? `BSE:${item.bseCode}` : ""}</span>
                      <span>{item.isin}</span>
                    </div>
                  </Command.Item>
                ))}
            </Command.Group>

            <Command.Group heading="Focus Stages" className="mt-2 px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">
              {STAGE_ACTIONS.filter((s) => !query.trim() || s.label.toLowerCase().includes(query.toLowerCase())).map((s) => (
                <Command.Item
                  key={s.id}
                  value={`stage:${s.id}`}
                  onSelect={() => {
                    setStage(s.id, undefined, s.label);
                    setCommandOpen(false);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2 text-[#F2EFE8] hover:bg-[#171A24]"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F2EFE8]">{s.label}</div>
                    <div className="text-[11px] text-[#9A9FAE]">{s.hint}</div>
                  </div>
                  <span className="font-mono text-[11px] text-[#9A9FAE]">{s.shortcut}</span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="Instrument Mode & Controls" className="mt-2 px-2 py-1 text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">
              <Command.Item
                value="toggle:depth"
                onSelect={() => {
                  setDepth(depth === "beginner" ? "pro" : "beginner");
                  setCommandOpen(false);
                }}
                className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2 text-xs text-[#F2EFE8] hover:bg-[#171A24]"
              >
                <span>Switch Depth Mode (Current: {depth === "beginner" ? "Beginner" : "Pro"})</span>
                <span className="font-mono text-[11px] text-[#D8B878]">Toggle</span>
              </Command.Item>
              <Command.Item
                value="toggle:compare"
                onSelect={() => {
                  toggleCompareMode();
                  setCommandOpen(false);
                }}
                className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2 text-xs text-[#F2EFE8] hover:bg-[#171A24]"
              >
                <span>{compareMode ? "Exit Split Compare" : "Enable 3-Subject Split Compare"}</span>
                <span className="font-mono text-[11px] text-[#8FB4FF]">Compare</span>
              </Command.Item>
              <Command.Item
                value="toggle:public"
                onSelect={async () => {
                  const next = !publicMode;
                  try {
                    await atlasApi.setMode(next);
                  } catch {
                    // ignore if backend rejects
                  }
                  setPublicMode(next);
                  setCommandOpen(false);
                }}
                className="flex cursor-pointer items-center justify-between rounded-[6px] px-3 py-2 text-xs text-[#F2EFE8] hover:bg-[#171A24]"
              >
                <span>Toggle Disclosure Mode (Current: {publicMode ? "Public" : "Personal"})</span>
                <span className="font-mono text-[11px] text-[#E6A447]">{publicMode ? "PUBLIC" : "PERSONAL"}</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
