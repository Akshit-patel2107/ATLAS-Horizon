"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { AIQueryResponse, MarketIntelligenceSnapshot } from "@atlas/contracts";
import { AtlasLogo, InstrumentButton, StatusBadge } from "@atlas/ui";
import { formatPercentChange } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore, type FocusStageKind } from "@/lib/store";
import { CommandBar } from "@/components/CommandBar";
import { CompanyWorkspace } from "@/components/CompanyWorkspace";
import { DerivativesStage, RadarStage, ReplayStage, TodayStage, UniverseStage } from "@/components/MarketsAndDerivativesStages";
import { IntelligenceStage, PortfolioStage, ResearchStage, SettingsStage } from "@/components/PortfolioResearchAndSettings";
import { ForecastStage, JournalStage, ThesesStage } from "@/components/StandoutStages";

const ORBIT_ITEMS: { id: FocusStageKind; code: string; label: string }[] = [
  { id: "today", code: "TDY", label: "Today" },
  { id: "universe", code: "UNI", label: "Universe" },
  { id: "radar", code: "SCN", label: "Radar" },
  { id: "company", code: "CMP", label: "Research" },
  { id: "derivatives", code: "F&O", label: "Derivatives" },
  { id: "research", code: "LAB", label: "Lab" },
  { id: "replay", code: "RPL", label: "Replay" },
  { id: "portfolio", code: "PRT", label: "Portfolio" },
  { id: "theses", code: "THS", label: "Theses" },
  { id: "journal", code: "JRN", label: "Mirror" },
  { id: "forecast", code: "FCS", label: "Forecast" },
  { id: "intelligence", code: "AI", label: "Intel" },
  { id: "settings", code: "SYS", label: "Account" },
];

const DEFAULT_WATCHLIST_SYMBOLS: Record<string, string> = {
  INE002A01018: "RELIANCE",
  INE467B01029: "TCS",
  INE040A01034: "HDFCBANK",
  INE009A01021: "INFY",
  INE090A01021: "ICICIBANK",
  INE062A01020: "SBIN",
  INE397D01024: "BHARTIARTL",
  INE154A01025: "ITC",
};

interface WatchQuote {
  isin: string;
  symbol: string;
  lastPrice: number;
  chgPct: number;
  closes: number[];
}

function MiniSparkline({ points, up }: { points: number[]; up: boolean }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points
    .slice(-14)
    .map((v, i, arr) => `${i === 0 ? "M" : "L"}${((i / (arr.length - 1)) * 42).toFixed(1)},${(15 - ((v - min) / span) * 13).toFixed(1)}`)
    .join(" ");
  return (
    <svg width="44" height="17" viewBox="0 0 44 17" aria-hidden="true">
      <path d={d} fill="none" stroke={up ? "#EEEAE4" : "#B8796A"} strokeWidth="1.25" />
    </svg>
  );
}

export function InvestigationCanvas({ initialTicker, initialStage }: { initialTicker?: string; initialStage?: string }) {
  const {
    stage, setStage, subjects, depth, setDepth, publicMode, setPublicMode,
    setCommandOpen, rightPanelOpen, setRightPanelOpen, bottomDockOpen, setBottomDockOpen,
    rightPanelWidth, bottomDockHeight, setLayoutSizes,
    pinnedWatchlist, trail, jumpToTrail, user, token, hydrateFromStorage,
  } = useAtlasStore();

  const [headerIntel, setHeaderIntel] = useState<MarketIntelligenceSnapshot | null>(null);
  const [watchlistQuotes, setWatchlistQuotes] = useState<WatchQuote[]>([]);
  const [atlasRead, setAtlasRead] = useState<Awaited<ReturnType<typeof atlasApi.atlasRead>> | null>(null);
  const [railTab, setRailTab] = useState<"context" | "watchlist" | "wire">("context");
  const [askExpanded, setAskExpanded] = useState(false);

  const [aiReport, setAiReport] = useState<AIQueryResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLang, setAiLang] = useState<"en" | "hi" | "hinglish">("en");
  const [dockNews, setDockNews] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [dockNotes, setDockNotes] = useState("• Observatory log: verify evidence, sample size & invalidation rule before capital allocation.");

  useEffect(() => {
    hydrateFromStorage();
    atlasApi.mode().then((m) => setPublicMode(m.publicMode)).catch(() => {});
  }, [hydrateFromStorage, setPublicMode]);

  useEffect(() => {
    if (initialTicker) setStage("company", initialTicker, initialTicker);
    else if (initialStage && ORBIT_ITEMS.some((t) => t.id === initialStage)) setStage(initialStage as FocusStageKind);
  }, [initialTicker, initialStage, setStage]);

  // Ctrl/Cmd+J toggles Context Rail
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setRightPanelOpen(!rightPanelOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rightPanelOpen, setRightPanelOpen]);

  // Load header index strip + watchlist sparklines when in Personal Mode
  useEffect(() => {
    atlasApi.news("", 8).then((r) => setDockNews(r.items || [])).catch(() => {});
    if (publicMode) {
      setHeaderIntel(null);
      setWatchlistQuotes([]);
      setAtlasRead(null);
      return;
    }
    atlasApi.marketIntelligence().then(setHeaderIntel).catch(() => {});
    Promise.all(
      pinnedWatchlist.slice(0, 8).map(async (isin) => {
        try {
          const [q, c] = await Promise.all([atlasApi.quote(isin), atlasApi.candles(isin, "1d", 20)]);
          return {
            isin,
            symbol: DEFAULT_WATCHLIST_SYMBOLS[isin] || isin,
            lastPrice: q.payload.lastPrice,
            chgPct: q.payload.changePercent,
            closes: c.candles.map((bar) => bar.close),
          };
        } catch {
          return null;
        }
      })
    ).then((items) => setWatchlistQuotes(items.filter((x): x is WatchQuote => x !== null)));
  }, [publicMode, pinnedWatchlist]);

  // Context-aware ATLAS Read for selected subject
  useEffect(() => {
    if (publicMode || !subjects[0]) { setAtlasRead(null); return; }
    atlasApi.atlasRead(subjects[0]).then(setAtlasRead).catch(() => setAtlasRead(null));
  }, [subjects, publicMode]);

  const handleAskAi = async (query: string, langOverride?: string) => {
    const clean = query.trim();
    if (clean.length < 2) {
      setBottomDockOpen(true);
      setAiError("Please enter at least 2 characters for ATLAS Intelligence.");
      return;
    }
    setAiPrompt(clean);
    setBottomDockOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const ctxInstrument = subjects[0];
      const res = await atlasApi.aiQuery(clean, langOverride || aiLang, token, ctxInstrument);
      setAiReport(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed to run ATLAS Intelligence query.");
    } finally {
      setAiLoading(false);
    }
  };

  const startResize = (edge: "right" | "bottom") => (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initR = rightPanelWidth;
    const initB = bottomDockHeight;
    const onMove = (mv: MouseEvent) => {
      if (edge === "right") setLayoutSizes({ rightPanelWidth: Math.min(460, Math.max(296, initR - (mv.clientX - startX))) });
      else setLayoutSizes({ bottomDockHeight: Math.min(540, Math.max(240, initB - (mv.clientY - startY))) });
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const nifty = headerIntel?.indices?.find((i) => (i.payload.name || "").toUpperCase().includes("NIFTY 50"));
  const bank = headerIntel?.indices?.find((i) => (i.payload.name || "").toUpperCase().includes("NIFTY BANK"));
  const vix = headerIntel?.volatility?.indiaVix;
  const sr = aiReport?.structuredReport;

  return (
    <div
      className="flex min-h-screen flex-col overflow-x-hidden bg-[#0D0D0D] text-[#EEEAE4] lg:h-screen lg:overflow-hidden relative"
      style={
        {
          "--atlas-right-w": `${rightPanelWidth}px`,
          "--atlas-dock-h": `${Math.min(540, Math.max(bottomDockHeight, 340))}px`,
        } as React.CSSProperties
      }
      data-testid="atlas-app-shell"
    >
      {/* 48 px Top Observatory Header: Logo + Investigation Trail + Live Strip + Command/Controls (NO Sidebar!) */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#2C2B28] bg-[#0D0D0D] px-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link href="/" className="shrink-0 hover:opacity-90" aria-label="ATLAS Homepage">
            <span className="sm:hidden"><AtlasLogo variant="symbol" size={16} /></span>
            <span className="hidden sm:inline"><AtlasLogo variant="wordmark" size={16} /></span>
          </Link>

          {/* Investigation Trail across top (Prompt Section 4) */}
          <nav aria-label="Investigation Trail" data-testid="investigation-trail" className="hidden lg:flex shrink-0 items-center gap-1 border-l border-[#2C2B28] pl-3 text-[12px] text-[#8A8782] whitespace-nowrap">
            <span>NSE</span>
            {trail.slice(0, 2).reverse().map((step) => (
              <React.Fragment key={step.id}>
                <span>→</span>
                <button
                  type="button"
                  onClick={() => jumpToTrail(step)}
                  className={`max-w-[110px] truncate hover:text-[#EEEAE4] ${step.stage === stage ? "text-[#B99C72] font-medium" : "text-[#8A8782]"}`}
                >
                  {step.label}
                </button>
              </React.Fragment>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            data-testid="command-palette-trigger"
            className="flex min-w-0 items-center gap-1.5 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2.5 py-1 text-[12px] text-[#8A8782] hover:border-[#B99C72] hover:text-[#EEEAE4]"
          >
            <span className="hidden lg:inline truncate">Search company, radar, Ask ATLAS…</span>
            <span className="lg:hidden">Search…</span>
            <kbd className="rounded-[2px] bg-[#1C1C1C] px-1 font-mono text-[11px] text-[#B99C72]">⌘K</kbd>
          </button>

          {!publicMode && nifty && (
            <div className="hidden xl:flex shrink-0 items-center gap-3 whitespace-nowrap border-l border-[#2C2B28] pl-3 font-mono text-[12px]">
              <span className="whitespace-nowrap">NIFTY <strong className="text-[#EEEAE4]">{nifty.payload.lastPrice.toLocaleString("en-IN")}</strong> <span className={nifty.payload.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatPercentChange(nifty.payload.changePercent)}</span></span>
              {bank && <span className="whitespace-nowrap">BANK <strong className="text-[#EEEAE4]">{bank.payload.lastPrice.toLocaleString("en-IN")}</strong> <span className={bank.payload.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatPercentChange(bank.payload.changePercent)}</span></span>}
              <span className="whitespace-nowrap">VIX <strong className="text-[#B99C72]">{vix?.toFixed(2) ?? "—"}</strong></span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 text-[12px]">
          <button type="button" onClick={() => setBottomDockOpen(!bottomDockOpen)} data-testid="ask-atlas-toggle" className={`rounded-[3px] border px-2 py-1 font-mono ${bottomDockOpen ? "border-[#B99C72] text-[#B99C72] bg-[#151515]" : "border-[#2C2B28] text-[#8A8782]"}`}>
            <span className="sm:hidden">Ask</span>
            <span className="hidden sm:inline">Ask ATLAS</span>
          </button>
          <button type="button" onClick={() => setRightPanelOpen(!rightPanelOpen)} data-testid="evidence-toggle" className={`rounded-[3px] border px-2 py-1 font-mono ${rightPanelOpen ? "border-[#B99C72] text-[#B99C72] bg-[#151515]" : "border-[#2C2B28] text-[#8A8782]"}`}>
            <span className="sm:hidden">Rail</span>
            <span className="hidden sm:inline">Context Rail ⌘J</span>
          </button>
          <button type="button" onClick={() => setDepth(depth === "beginner" ? "pro" : "beginner")} data-testid="depth-toggle" className="hidden sm:inline rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 font-mono text-[#EEEAE4]">
            {depth === "beginner" ? "BEGINNER" : "EXPERT"}
          </button>
          <button
            type="button"
            data-testid="mode-toggle"
            onClick={async () => { const r = await atlasApi.setMode(!publicMode); setPublicMode(r.publicMode); }}
            className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5"
          >
            <StatusBadge status={publicMode ? "sample" : "eod"} label={publicMode ? "PUBLIC" : "PERSONAL"} />
          </button>
          <InstrumentButton size="sm" onClick={() => setStage("settings")}>
            <span className="sm:hidden">Acc</span>
            <span className="hidden sm:inline">{user ? user.fullName : "Account"}</span>
          </InstrumentButton>
        </div>
      </header>

      {/* Main Split Observatory Canvas (NO fixed left sidebar — full stage + optional Right Context Rail, cleared above bottom Orbit Switcher) */}
      <div className="flex flex-1 flex-col pb-16 lg:min-h-0 lg:flex-row lg:pb-[52px]">
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          <main className="flex-1 overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-7 pt-5 pb-6">
            {depth === "beginner" && (
              <div className="mb-3 border-l-2 border-[#B99C72] bg-[#151515] px-3 py-1.5 text-[12px] text-[#8A8782]">
                <strong className="text-[#EEEAE4] font-normal">Beginner Mode:</strong> Showing plain-language drivers, risk notes, and sample-size caveats alongside institutional tables. Toggle to <span className="font-mono text-[#B99C72]">EXPERT</span> in the top bar anytime.
              </div>
            )}
            {stage === "today" && <TodayStage onExplain={(q) => handleAskAi(q)} />}
            {stage === "universe" && <UniverseStage />}
            {stage === "company" && <CompanyWorkspace onExplain={(q) => handleAskAi(q)} />}
            {stage === "radar" && <RadarStage />}
            {stage === "derivatives" && <DerivativesStage />}
            {stage === "portfolio" && <PortfolioStage />}
            {stage === "theses" && <ThesesStage />}
            {stage === "journal" && <JournalStage />}
            {stage === "forecast" && <ForecastStage />}
            {stage === "research" && <ResearchStage />}
            {stage === "replay" && <ReplayStage />}
            {stage === "intelligence" && <IntelligenceStage onAskAi={(q) => handleAskAi(q)} />}
            {stage === "settings" && <SettingsStage />}
          </main>

          {/* Bottom Docked Expandable Ask ATLAS Panel (Prompt Section 5.10) */}
          {bottomDockOpen && (
            <section
              data-testid="ask-atlas-dock"
              className={
                askExpanded
                  ? "fixed inset-2 sm:inset-3 z-50 flex flex-col border border-[#B99C72] bg-[#0D0D0D] shadow-2xl"
                  : "flex h-[min(var(--atlas-dock-h),48vh)] min-h-[280px] shrink-0 flex-col border-t border-[#2C2B28] bg-[#151515] relative"
              }
            >
              {!askExpanded && <div onMouseDown={startResize("bottom")} className="hidden lg:block absolute left-0 right-0 top-0 h-1.5 cursor-row-resize hover:bg-[#B99C72]/50 z-10" />}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] px-4 py-2 text-[12px]">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[#B99C72]">Ask ATLAS</span>
                  {(["en", "hi", "hinglish"] as const).map((lc) => (
                    <button key={lc} type="button" onClick={() => setAiLang(lc)} className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[11px] uppercase ${aiLang === lc ? "bg-[#EEEAE4] text-[#0D0D0D]" : "border border-[#2C2B28] text-[#8A8782]"}`}>
                      {lc}
                    </button>
                  ))}
                  <span className="hidden sm:inline font-mono text-[#8A8782]">Context: {subjects[0]}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => setAskExpanded(!askExpanded)} className="rounded-[2px] border border-[#2C2B28] px-2 py-0.5 font-mono text-[#EEEAE4] hover:border-[#B99C72]">
                    {askExpanded ? "Dock to Bottom" : "Expand Full Screen"}
                  </button>
                  <button type="button" onClick={() => { setAskExpanded(false); setBottomDockOpen(false); }} className="rounded-[2px] border border-[#2C2B28] px-2 py-0.5 font-mono text-[#8A8782]">
                    Close
                  </button>
                </div>
              </div>

              <div
                className={
                  askExpanded
                    ? "flex flex-1 min-h-0 flex-col"
                    : "grid flex-1 min-h-0 gap-5 overflow-y-auto px-4 sm:px-5 py-3.5 lg:grid-cols-12 text-[13.5px] leading-[1.6]"
                }
              >
                <div
                  className={
                    askExpanded
                      ? "shrink-0 border-b border-[#2C2B28] bg-[#151515]/55 px-6 py-3.5 space-y-2.5"
                      : "lg:col-span-4 xl:col-span-3 space-y-2.5"
                  }
                >
                  <form onSubmit={(e) => { e.preventDefault(); if (aiPrompt.trim()) handleAskAi(aiPrompt.trim()); }} className="flex gap-2">
                    <input
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      data-testid="ai-drawer-input"
                      placeholder="Why did NIFTY move, compare peers, check risks…"
                      className={`flex-1 min-w-0 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] text-[#EEEAE4] ${askExpanded ? "px-3 py-2 text-[14px]" : "px-2.5 py-1.5 text-[13px]"}`}
                    />
                    <InstrumentButton size={askExpanded ? "md" : "sm"} variant="primary" type="submit" disabled={aiLoading}>{aiLoading ? "…" : "Ask"}</InstrumentButton>
                  </form>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className={`flex flex-wrap gap-1.5 ${askExpanded ? "text-[12px]" : "text-[11.5px]"}`}>
                      {["Today's behaviour", "Weekly view", "Compare Nifty", "Portfolio & risk check"].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => handleAskAi(`${chip} for ${subjects[0]}`)}
                          className={`rounded-[2px] border border-[#2C2B28] bg-[#0D0D0D] text-[#8A8782] hover:border-[#B99C72] hover:text-[#EEEAE4] ${askExpanded ? "px-2.5 py-1" : "px-2 py-0.5"}`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    {askExpanded && aiLoading && <span className="font-mono text-[12px] text-[#B99C72]">Gathering evidence & running deterministic tools…</span>}
                  </div>
                  {!askExpanded && aiLoading && <div className="font-mono text-[12px] text-[#B99C72]">Gathering evidence & running deterministic tools…</div>}
                  {aiError && (
                    <div role="alert" className="rounded-[3px] border border-[#B8796A] bg-[#0D0D0D] px-3 py-2 text-[12.5px] text-[#B8796A]">
                      {aiError}
                    </div>
                  )}
                </div>

                {/* Structured Answer & Sources Side-by-Side (Section 5.10) */}
                <div
                  className={
                    askExpanded
                      ? "flex-1 min-h-0 overflow-y-auto px-6 lg:px-10 py-6"
                      : "lg:col-span-8 xl:col-span-9 min-w-0 overflow-y-auto pr-1"
                  }
                >
                  {aiReport && sr ? (
                    <div
                      className={`transition-opacity ${aiLoading ? "opacity-50" : "opacity-100"} ${askExpanded ? "space-y-5 text-[14px] leading-[1.68]" : "space-y-3 text-[13.5px] leading-[1.6]"}`}
                      data-testid="ai-structured-report"
                    >
                      <div className={`flex flex-wrap items-center gap-2 border-b border-[#2C2B28]/70 ${askExpanded ? "pb-3 gap-2.5" : "pb-2"}`}>
                        <StatusBadge status={aiReport.modelMode === "GEMINI_LIVE" || aiReport.modelMode === "OLLAMA_LIVE" ? "live" : "eod"} label={aiReport.modelMode || "TOOLS"} />
                        <StatusBadge status={aiReport.unmatchedNumbersCheck?.passed ? "live" : "unavailable"} label={aiReport.unmatchedNumbersCheck?.passed ? "All Numbers Verified" : "Unmatched Flag"} />
                        <span className="font-mono text-[11px] text-[#8A8782]">{aiReport.agentsInvoked.join(" · ")}</span>
                        {sr.confidence && <span className="font-mono text-[11px] text-[#B99C72]">{sr.confidence}</span>}
                        {aiReport.costEstimate && <span className="font-mono text-[#8A8782]">Est ₹{aiReport.costEstimate.inr}</span>}
                      </div>
                      <div className={`grid ${askExpanded ? "gap-8 lg:grid-cols-12" : "gap-5 xl:grid-cols-12"}`}>
                        <div className={`${askExpanded ? "lg:col-span-5 space-y-2.5 lg:border-r lg:border-[#2C2B28]/60 lg:pr-8" : "xl:col-span-5 space-y-1.5"}`}>
                          <div className="font-medium text-[#EEEAE4]">1. Verified Facts & Sources</div>
                          {sr.facts?.map((f, i) => <p key={i} className="text-[#EEEAE4]/90">• {f}</p>)}
                          {sr.sourcesWithDates?.map((src, i) => {
                            const label =
                              typeof src === "string"
                                ? src
                                : `${src.source || "Verified source"}${src.as_of || src.timestamp ? ` (${String(src.as_of || src.timestamp).slice(0, 16)})` : ""}`;
                            return <p key={i} className="font-mono text-[11px] text-[#B99C72]">Source: {label}</p>;
                          })}
                        </div>
                        <div className={`${askExpanded ? "lg:col-span-7 space-y-2.5" : "xl:col-span-7 space-y-1.5"}`}>
                          <div className="font-medium text-[#B99C72]">2. Synthesis, Counter-Signals & Risks</div>
                          {sr.interpretation?.map((it, i) => <p key={i} className="whitespace-pre-line text-[#EEEAE4]">• {it}</p>)}
                          {sr.conflictingEvidence?.map((cf, i) => <p key={i} className="text-[#8A8782]">Counter-signal: {cf}</p>)}
                          {sr.missingData?.map((md, i) => <p key={i} className="pt-0.5 text-[#D4A857]">Missing: {md}</p>)}
                          {sr.risks?.map((rk, i) => <p key={i} className="pt-0.5 text-[#B8796A]">Risk: {rk}</p>)}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`${askExpanded ? "text-[14px]" : "text-[13.5px]"} text-[#8A8782]`}>Select a quick chip, click <strong className="text-[#EEEAE4] font-normal">Analyse / Analyse Market</strong>, or ask any question. Answers separate verified Facts, Deterministic Calculations, Synthesis, and Missing Data.</div>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Right Context Rail (320px resizable — Context & ATLAS Read / Pinned Watchlist / Wire & Notes) */}
        {rightPanelOpen && (
          <aside
            className="flex w-full shrink-0 flex-col border-t border-[#2C2B28] bg-[#151515] lg:w-[var(--atlas-right-w)] lg:border-t-0 lg:border-l relative pb-2"
            data-testid="evidence-drawer"
            aria-label="Context Rail"
          >
            <div onMouseDown={startResize("right")} className="hidden lg:block absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[#B99C72]/50" />
            <div className="flex items-center justify-between border-b border-[#2C2B28] px-3 py-2">
              <div className="flex gap-1 text-[12px]">
                {([
                  { id: "context", label: "ATLAS Read" },
                  { id: "watchlist", label: `Watch (${watchlistQuotes.length})` },
                  { id: "wire", label: "Wire & Notes" },
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRailTab(t.id)}
                    className={`rounded-[2px] px-2 py-0.5 ${railTab === t.id ? "bg-[#EEEAE4] text-[#0D0D0D] font-medium" : "text-[#8A8782] hover:text-[#EEEAE4]"}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setRightPanelOpen(false)} className="rounded-[2px] border border-[#2C2B28] px-1.5 py-0.5 text-[11px] text-[#8A8782]">Hide</button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-[13px]">
              {railTab === "context" && (
                <>
                  {!publicMode && atlasRead?.ready ? (
                    <section className="border-b border-[#2C2B28] pb-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[12px] text-[#B99C72]">{atlasRead.symbol} ({atlasRead.asOfDate})</span>
                        <StatusBadge status="eod" label={`${atlasRead.barsCount} bars`} />
                      </div>
                      <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-[12px] font-mono">
                        <dt className="font-sans text-[#8A8782]">Trend</dt><dd className="text-[#EEEAE4]">{atlasRead.trend}</dd>
                        <dt className="font-sans text-[#8A8782]">RSI 14</dt><dd className="text-[#EEEAE4]">{atlasRead.rsi14}</dd>
                        <dt className="font-sans text-[#8A8782]">14D ATR %</dt><dd className="text-[#EEEAE4]">{atlasRead.avgRange14Pct}%</dd>
                        <dt className="font-sans text-[#8A8782]">Vol vs 20D Avg</dt><dd className="text-[#EEEAE4]">{atlasRead.volumeVs20dAvg ? `${atlasRead.volumeVs20dAvg}×` : "—"}</dd>
                        <dt className="font-sans text-[#8A8782]">20D High / Low</dt><dd className="text-[#EEEAE4]">{atlasRead.high20d} / {atlasRead.low20d}</dd>
                      </dl>

                      {atlasRead.whatFollowedSimilarDays ? (
                        <div className="mt-2 border-t border-[#2C2B28]/70 pt-2">
                          <div className="text-[12px] font-medium text-[#B99C72]">What followed similar days</div>
                          <dl className="mt-1 grid grid-cols-[1fr_auto] gap-y-1 text-[12px] font-mono">
                            <dt className="font-sans text-[#8A8782]">Similar days found</dt><dd>{atlasRead.whatFollowedSimilarDays.similarDaysFound}</dd>
                            <dt className="font-sans text-[#8A8782]">Higher 5 days later</dt><dd className="text-[#EEEAE4]">{atlasRead.whatFollowedSimilarDays.higher5DaysLaterPct}%</dd>
                            <dt className="font-sans text-[#8A8782]">All days higher</dt><dd>{atlasRead.whatFollowedSimilarDays.allDaysHigherPct}%</dd>
                            <dt className="font-sans text-[#8A8782]">Median 5D outcome</dt><dd>{atlasRead.whatFollowedSimilarDays.medianOutcomePct}%</dd>
                            <dt className="font-sans text-[#8A8782]">8-in-10 range</dt><dd>{atlasRead.whatFollowedSimilarDays.p10OutcomePct}% to {atlasRead.whatFollowedSimilarDays.p90OutcomePct}%</dd>
                          </dl>
                          <p className="mt-1 text-[11px] leading-snug text-[#8A8782]">{atlasRead.whatFollowedSimilarDays.caveat}</p>
                        </div>
                      ) : atlasRead.insufficientSimilarReason && (
                        <p className="text-[11px] text-[#D4A857]">{atlasRead.insufficientSimilarReason}</p>
                      )}
                    </section>
                  ) : (
                    <div className="text-[12px] text-[#8A8782]">
                      {publicMode ? "Exchange empirical read withheld in PUBLIC mode." : "Select any NSE/BSE ticker to load its 91-session ATLAS Read & similar-day outcomes."}
                    </div>
                  )}

                  {/* Quick inline Ask ATLAS trigger */}
                  <form onSubmit={(e) => { e.preventDefault(); if (aiPrompt.trim()) handleAskAi(aiPrompt.trim()); }} className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#EEEAE4]">Ask about {subjects[0]}</span>
                      {aiReport && !bottomDockOpen && (
                        <button type="button" onClick={() => setBottomDockOpen(true)} className="font-mono text-[11px] text-[#B99C72] hover:underline">
                          View Report ↓
                        </button>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <input value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="Why did it move? Any risks?" className="flex-1 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[12px] text-[#EEEAE4]" />
                      <InstrumentButton size="sm" variant="primary" type="submit" disabled={aiLoading}>{aiLoading ? "…" : "Ask"}</InstrumentButton>
                    </div>
                    <div className="flex flex-wrap gap-1 text-[11px]">
                      {["Today's behaviour", "Weekly view", "Compare Nifty", "Risks"].map((chip) => (
                        <button key={chip} type="button" onClick={() => handleAskAi(`${chip} for ${subjects[0]}`)} className="rounded-[2px] border border-[#2C2B28] bg-[#0D0D0D] px-1.5 py-0.5 text-[#8A8782] hover:border-[#B99C72] hover:text-[#EEEAE4]">
                          {chip}
                        </button>
                      ))}
                    </div>
                  </form>
                </>
              )}

              {railTab === "watchlist" && (
                <div className="divide-y divide-[#2C2B28]/70">
                  {publicMode ? (
                    <div className="text-[12px] text-[#D4A857]">Watchlist prices paused in PUBLIC mode.</div>
                  ) : watchlistQuotes.map((w) => {
                    const selected = stage === "company" && subjects[0] === w.isin;
                    return (
                      <button
                        key={w.isin}
                        type="button"
                        onClick={() => setStage("company", w.isin, w.symbol)}
                        className={`flex w-full items-center justify-between py-2 text-left text-[13px] ${selected ? "bg-[#1C1C1C] px-2 border-l-2 border-l-[#B99C72]" : "hover:bg-[#1C1C1C] px-1"}`}
                      >
                        <div>
                          <div className="font-mono text-[12px] font-medium text-[#EEEAE4]">{w.symbol}</div>
                          <div className={`font-mono text-[12px] ${w.chgPct >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>
                            {w.chgPct >= 0 ? "▲ +" : "▼ "}{w.chgPct.toFixed(2)}%
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <MiniSparkline points={w.closes} up={w.chgPct >= 0} />
                          <span className="font-mono text-[12px] text-[#EEEAE4]">{w.lastPrice.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {railTab === "wire" && (
                <div className="space-y-3 text-[12px]">
                  <textarea value={dockNotes} onChange={(e) => setDockNotes(e.target.value)} rows={4} className="w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] p-2 font-mono text-[#EEEAE4]" />
                  <div className="space-y-2 border-t border-[#2C2B28] pt-2">
                    <div className="font-medium text-[#B99C72]">Permitted Wires</div>
                    {dockNews.map((n, i) => (
                      <a key={i} href={n.link} target="_blank" rel="noreferrer" className="block text-[#EEEAE4] hover:text-[#B99C72]">
                        <span className="font-mono text-[#8A8782]">[{n.source}]</span> {n.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom-Centre Floating Orbit Switcher (Prompt Section 4 — Zero Fixed Left Sidebar) */}
      <nav
        aria-label="Orbit Switcher"
        data-testid="orbit-switcher"
        className="fixed bottom-2.5 left-1/2 z-30 flex max-w-[95vw] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-[4px] border border-[#2C2B28] bg-[#151515]/95 px-2 py-1 shadow-xl backdrop-blur"
      >
        {ORBIT_ITEMS.map((item) => {
          const active = stage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`stage-btn-${item.id}`}
              onClick={() => setStage(item.id, item.id === "company" ? subjects[0] : undefined, item.label)}
              className={`shrink-0 rounded-[3px] px-2.5 py-1 text-[12px] transition-colors ${
                active ? "bg-[#EEEAE4] text-[#0D0D0D] font-medium" : "text-[#8A8782] hover:bg-[#1C1C1C] hover:text-[#EEEAE4]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <CommandBar onAskAi={handleAskAi} />
    </div>
  );
}
