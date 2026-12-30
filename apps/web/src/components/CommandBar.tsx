"use client";

import React, { useEffect, useState } from "react";
import { Command } from "cmdk";
import { StatusBadge } from "@atlas/ui";
import { atlasApi, type SearchInstrumentItem } from "@/lib/api";
import { useAtlasStore, type FocusStageKind } from "@/lib/store";

const STAGE_ACTIONS: { id: FocusStageKind; label: string; hint: string; shortcut: string }[] = [
  { id: "today", label: "Market Today & Movers", hint: "Session clock, indices, breadth, gainers/losers, surges", shortcut: "1" },
  { id: "universe", label: "Market Universe Treemap", hint: "Sqrt-scaled ECharts treemap + virtualised sortable table", shortcut: "2" },
  { id: "company", label: "Company Lens & Charts", hint: "Price + RSI/MACD panes, Business, Events, Derivatives, Risk", shortcut: "3" },
  { id: "radar", label: "Screener & Radar", hint: "AND/OR rule builder, 32px sortable hits, invalidation", shortcut: "4" },
  { id: "derivatives", label: "Derivatives & Payoff", hint: "NSE FO Bhavcopy chain, parity IV, OI chart, payoff sliders", shortcut: "5" },
  { id: "portfolio", label: "Portfolio & Stress Test", hint: "Works without login: CSV preview, XIRR, HHI, shock scenarios", shortcut: "6" },
  { id: "theses", label: "Thesis Tracker", hint: "Flagship thesis monitor (Holding / Weakening / Broken)", shortcut: "T" },
  { id: "journal", label: "Trading Mirror & Risk Before Entry", hint: "Log trades, setup/weekday/mistake audit & pre-trade sizing", shortcut: "M" },
  { id: "forecast", label: "Walk-Forward Forecasting", hint: "Purged OOS statistical evaluation & 'No reliable edge' gate", shortcut: "F" },
  { id: "research", label: "Research Lab Backtester", hint: "Causal IS/OOS strategy test, drawdown curve, trade ledger", shortcut: "8" },
  { id: "replay", label: "Causal Market Replay", hint: "Server-blocked future bars + simulated fill log", shortcut: "9" },
  { id: "intelligence", label: "ATLAS Intelligence & AMFI", hint: "Full-screen AI, AMFI daily NAVs, Mint & RBI RSS wires", shortcut: "0" },
  { id: "settings", label: "Data Health, Groww & Privacy", hint: "Provider diagnostics, Public/Personal lock, DPDP export/erase", shortcut: "S" },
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
        setResults(await atlasApi.search(q || "RELIANCE", 12));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 100);
    return () => clearTimeout(t);
  }, [query, commandOpen, publicMode]);

  if (!commandOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0D0D0D]/80 px-4 pt-14"
      role="dialog"
      aria-modal="true"
      aria-label="ATLAS Command Bar"
      data-testid="command-palette-dialog"
      onClick={(e) => { if (e.target === e.currentTarget) setCommandOpen(false); }}
    >
      <div className="cmdk-root w-full max-w-2xl overflow-hidden rounded-[3px] border border-[#2C2B28] bg-[#151515]">
        <Command shouldFilter={false}>
          <div className="flex items-center gap-3 border-b border-[#2C2B28] px-3 py-2.5">
            <span className="font-mono text-[12px] text-[#B99C72]">⌘K</span>
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search ISIN, NSE/BSE symbol, screen, or Ask ATLAS..."
              className="w-full bg-transparent text-[14px] text-[#EEEAE4] placeholder:text-[#8A8782]"
              data-testid="command-palette-input"
            />
            <button type="button" onClick={() => setCommandOpen(false)} className="rounded-[2px] border border-[#2C2B28] px-1.5 py-0.5 font-mono text-[12px] text-[#8A8782]">ESC</button>
          </div>

          <Command.List className="max-h-[420px] overflow-y-auto p-1.5 text-[13px]">
            {query.trim().length > 2 && (
              <Command.Group heading="Ask ATLAS Intelligence" className="px-2 py-1 text-[12px] text-[#8A8782]">
                <Command.Item
                  value={`ai:${query}`}
                  onSelect={() => { const q = query.trim(); setCommandOpen(false); onAskAi(q); }}
                  className="mt-1 flex cursor-pointer items-center justify-between rounded-[3px] border border-[#B99C72]/40 bg-[#1C1C1C] px-3 py-2 text-[#EEEAE4]"
                >
                  <span>Ask ATLAS: &ldquo;{query.trim()}&rdquo;</span>
                  <span className="font-mono text-[12px] text-[#B99C72]">Enter ↵</span>
                </Command.Item>
              </Command.Group>
            )}

            <Command.Group heading={searching ? "Searching 7,529 ISINs…" : "Instruments (ISIN · NSE · BSE)"} className="px-2 py-1 text-[12px] text-[#8A8782]">
              {publicMode && <div className="px-2 py-1.5 text-[12px] text-[#D4A857]">PUBLIC mode: Exchange search paused until licensed feed.</div>}
              {!publicMode && results.map((item) => (
                <Command.Item
                  key={item.isin}
                  value={item.isin}
                  onSelect={() => { setStage("company", item.isin, item.symbol); setCommandOpen(false); }}
                  className="flex cursor-pointer items-center justify-between rounded-[3px] px-2.5 py-1.5 text-[#EEEAE4] hover:bg-[#1C1C1C]"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-medium text-[#B99C72]">{item.symbol}</span>
                    <span className="text-[13px]">{item.name}</span>
                    {item.hasFno && <StatusBadge status="eod" label="F&O" />}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[12px] text-[#8A8782]">
                    <span>{item.segment}</span>
                    <span>{item.isin}</span>
                  </div>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="Screens & Controls" className="mt-1 px-2 py-1 text-[12px] text-[#8A8782]">
              {STAGE_ACTIONS.filter((s) => !query.trim() || s.label.toLowerCase().includes(query.toLowerCase())).map((s) => (
                <Command.Item
                  key={s.id}
                  value={`stage:${s.id}`}
                  onSelect={() => { setStage(s.id, undefined, s.label); setCommandOpen(false); }}
                  className="flex cursor-pointer items-center justify-between rounded-[3px] px-2.5 py-1.5 text-[#EEEAE4] hover:bg-[#1C1C1C]"
                >
                  <span><strong className="font-medium">{s.label}</strong> <span className="text-[12px] text-[#8A8782]">— {s.hint}</span></span>
                  <span className="font-mono text-[12px] text-[#8A8782]">{s.shortcut}</span>
                </Command.Item>
              ))}
              <Command.Item value="toggle:depth" onSelect={() => { setDepth(depth === "beginner" ? "pro" : "beginner"); setCommandOpen(false); }} className="flex cursor-pointer justify-between rounded-[3px] px-2.5 py-1.5 hover:bg-[#1C1C1C]">
                <span>Switch Depth (Current: {depth})</span><span className="font-mono text-[#B99C72]">Toggle</span>
              </Command.Item>
              <Command.Item value="toggle:compare" onSelect={() => { toggleCompareMode(); setCommandOpen(false); }} className="flex cursor-pointer justify-between rounded-[3px] px-2.5 py-1.5 hover:bg-[#1C1C1C]">
                <span>{compareMode ? "Exit Split Compare" : "Enable 3-Subject Split Compare"}</span><span className="font-mono text-[#EEEAE4]">Compare</span>
              </Command.Item>
              <Command.Item value="toggle:mode" onSelect={async () => { const res = await atlasApi.setMode(!publicMode); setPublicMode(res.publicMode); setCommandOpen(false); }} className="flex cursor-pointer justify-between rounded-[3px] px-2.5 py-1.5 hover:bg-[#1C1C1C]">
                <span>Toggle Disclosure Mode (Current: {publicMode ? "PUBLIC" : "PERSONAL"})</span><span className="font-mono text-[#D4A857]">Switch</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
