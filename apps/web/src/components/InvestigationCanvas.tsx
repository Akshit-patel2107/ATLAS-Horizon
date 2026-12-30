"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { AIQueryResponse, MarketIntelligenceSnapshot } from "@atlas/contracts";
import { AtlasLogo, InstrumentButton, StatusBadge } from "@atlas/ui";
import { formatINR, formatPercentChange } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore, type BottomDockTab, type FocusStageKind } from "@/lib/store";
import { CommandBar } from "@/components/CommandBar";
import { CompanyWorkspace } from "@/components/CompanyWorkspace";
import { DerivativesStage, RadarStage, ReplayStage, TodayStage, UniverseStage } from "@/components/MarketsAndDerivativesStages";
import { IntelligenceStage, PortfolioStage, ResearchStage, SettingsStage } from "@/components/PortfolioResearchAndSettings";
import { ForecastStage, JournalStage, ThesesStage } from "@/components/StandoutStages";

const RAIL_ITEMS: { id: FocusStageKind; code: string; label: string }[] = [
  { id: "today", code: "TDY", label: "Today" },
  { id: "universe", code: "UNI", label: "Universe" },
  { id: "company", code: "CMP", label: "Company" },
  { id: "radar", code: "SCN", label: "Screener" },
  { id: "derivatives", code: "F&O", label: "Derivatives" },
  { id: "portfolio", code: "PRT", label: "Portfolio" },
  { id: "theses", code: "THS", label: "Theses" },
  { id: "journal", code: "JRN", label: "Journal" },
  { id: "forecast", code: "FCS", label: "Forecast" },
  { id: "research", code: "LAB", label: "Research" },
  { id: "replay", code: "RPL", label: "Replay" },
  { id: "intelligence", code: "AI", label: "Intel" },
  { id: "settings", code: "SYS", label: "Health" },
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
    .map((v, i, arr) => `${i === 0 ? "M" : "L"}${((i / (arr.length - 1)) * 44).toFixed(1)},${(16 - ((v - min) / span) * 14).toFixed(1)}`)
    .join(" ");
  return (
    <svg width="46" height="18" viewBox="0 0 46 18" aria-hidden="true">
      <path d={d} fill="none" stroke={up ? "#8FB4FF" : "#E8786B"} strokeWidth="1.25" />
    </svg>
  );
}

export function InvestigationCanvas({ initialTicker, initialStage }: { initialTicker?: string; initialStage?: string }) {
  const {
    stage, setStage, subjects, depth, setDepth, publicMode, setPublicMode,
    setCommandOpen, rightPanelOpen, setRightPanelOpen, leftPanelOpen, setLeftPanelOpen,
    bottomDockOpen, setBottomDockOpen, bottomDockTab, setBottomDockTab,
    leftPanelWidth, rightPanelWidth, bottomDockHeight, setLayoutSizes,
    pinnedWatchlist, user, token, hydrateFromStorage,
  } = useAtlasStore();

  const [headerIntel, setHeaderIntel] = useState<MarketIntelligenceSnapshot | null>(null);
  const [watchlistQuotes, setWatchlistQuotes] = useState<WatchQuote[]>([]);
  const [atlasRead, setAtlasRead] = useState<Awaited<ReturnType<typeof atlasApi.atlasRead>> | null>(null);
  const [aiReport, setAiReport] = useState<AIQueryResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLang, setAiLang] = useState<"en" | "hi" | "hinglish">("en");
  const [dockNews, setDockNews] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [dockNotes, setDockNotes] = useState("• Tracking delivery % and Nifty breadth regime cleanly without price guesses.");

  useEffect(() => {
    hydrateFromStorage();
    atlasApi.mode().then((m) => setPublicMode(m.publicMode)).catch(() => {});
  }, [hydrateFromStorage, setPublicMode]);

  useEffect(() => {
    if (initialTicker) setStage("company", initialTicker, initialTicker);
    else if (initialStage && RAIL_ITEMS.some((t) => t.id === initialStage)) setStage(initialStage as FocusStageKind);
  }, [initialTicker, initialStage, setStage]);

  // Keyboard Ctrl/Cmd+J toggles Right Context/ATLAS AI panel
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
    setRightPanelOpen(true);
    setAiLoading(true);
    try {
      const res = await atlasApi.aiQuery(query, langOverride || aiLang, token, subjects[0]);
      setAiReport(res);
    } finally {
      setAiLoading(false);
    }
  };

  const startResize = (edge: "left" | "right" | "bottom") => (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initL = leftPanelWidth;
    const initR = rightPanelWidth;
    const initB = bottomDockHeight;
    const onMove = (mv: MouseEvent) => {
      if (edge === "left") setLayoutSizes({ leftPanelWidth: Math.min(280, Math.max(185, initL + (mv.clientX - startX))) });
      else if (edge === "right") setLayoutSizes({ rightPanelWidth: Math.min(440, Math.max(290, initR - (mv.clientX - startX))) });
      else setLayoutSizes({ bottomDockHeight: Math.min(280, Math.max(110, initB - (mv.clientY - startY))) });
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
      className="flex min-h-screen flex-col overflow-x-hidden bg-[#07080D] text-[#F2EFE8] lg:h-screen lg:overflow-hidden"
      style={
        {
          "--atlas-left-w": `${leftPanelWidth}px`,
          "--atlas-right-w": `${rightPanelWidth}px`,
          "--atlas-dock-h": `${bottomDockHeight}px`,
        } as React.CSSProperties
      }
      data-testid="atlas-app-shell"
    >
      {/* 48 px Fixed Top Instrument Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-1.5 sm:gap-3 border-b border-[#252A38] bg-[#07080D] px-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link href="/" className="shrink-0 hover:opacity-90" aria-label="ATLAS Homepage">
            <span className="sm:hidden"><AtlasLogo variant="symbol" size={16} /></span>
            <span className="hidden sm:inline"><AtlasLogo variant="wordmark" size={16} /></span>
          </Link>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            data-testid="command-palette-trigger"
            className="flex min-w-0 items-center gap-1.5 sm:gap-2 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 sm:px-2.5 py-1 text-[12px] sm:text-[13px] text-[#9A9FAE] hover:border-[#D8B878] hover:text-[#F2EFE8]"
          >
            <span className="hidden sm:inline truncate">Search ISIN / Symbol / Command…</span>
            <span className="sm:hidden">Search…</span>
            <kbd className="rounded-[2px] bg-[#171A24] px-1 font-mono text-[11px] sm:text-[12px] text-[#D8B878]">⌘K</kbd>
          </button>

          {/* Compact Header Index Strip */}
          {!publicMode && nifty && (
            <div className="hidden xl:flex items-center gap-4 border-l border-[#252A38] pl-3 font-mono text-[12px]">
              <span>NIFTY <strong className="text-[#F2EFE8]">{nifty.payload.lastPrice.toLocaleString("en-IN")}</strong> <span className={nifty.payload.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>{formatPercentChange(nifty.payload.changePercent)}</span></span>
              {bank && <span>BANKNIFTY <strong className="text-[#F2EFE8]">{bank.payload.lastPrice.toLocaleString("en-IN")}</strong> <span className={bank.payload.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>{formatPercentChange(bank.payload.changePercent)}</span></span>}
              <span>VIX <strong className="text-[#D8B878]">{vix?.toFixed(2) ?? "—"}</strong></span>
              <span className="text-[#9A9FAE]">{headerIntel?.sessionStatus || "EOD"}</span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 text-[12px]">
          <button type="button" onClick={() => setLeftPanelOpen(!leftPanelOpen)} className={`hidden lg:inline rounded-[3px] border px-2 py-1 font-mono ${leftPanelOpen ? "border-[#D8B878]/50 text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"}`}>WL</button>
          <button type="button" onClick={() => setBottomDockOpen(!bottomDockOpen)} className={`hidden lg:inline rounded-[3px] border px-2 py-1 font-mono ${bottomDockOpen ? "border-[#D8B878]/50 text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"}`}>DOCK</button>
          <button type="button" onClick={() => setRightPanelOpen(!rightPanelOpen)} data-testid="evidence-toggle" className={`rounded-[3px] border px-2 py-1 font-mono ${rightPanelOpen ? "border-[#D8B878] text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"}`}>
            <span className="sm:hidden">AI</span>
            <span className="hidden sm:inline">READ / AI ⌘J</span>
          </button>
          <button type="button" onClick={() => setDepth(depth === "beginner" ? "pro" : "beginner")} data-testid="depth-toggle" className="hidden sm:inline rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-1 font-mono text-[#F2EFE8]">
            {depth.toUpperCase()}
          </button>
          <button
            type="button"
            data-testid="mode-toggle"
            onClick={async () => { const r = await atlasApi.setMode(!publicMode); setPublicMode(r.publicMode); }}
            className="rounded-[3px] border border-[#252A38] bg-[#11131B] px-1.5 py-0.5"
          >
            <StatusBadge status={publicMode ? "sample" : "eod"} label={publicMode ? "PUBLIC" : "PERSONAL"} />
          </button>
          <InstrumentButton size="sm" onClick={() => setStage("settings")}>
            <span className="sm:hidden">Cfg</span>
            <span className="hidden sm:inline">{user ? user.fullName : "Settings"}</span>
          </InstrumentButton>
        </div>
      </header>

      {/* Main Responsive Instrument Split Body */}
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        {/* Narrow Left Screen Rail */}
        <nav aria-label="Terminal Modules" className="flex shrink-0 overflow-x-auto border-b border-[#252A38] bg-[#0B0D14] lg:w-14 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:border-b-0 lg:border-r">
          {RAIL_ITEMS.map((item) => {
            const active = stage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`stage-btn-${item.id}`}
                onClick={() => setStage(item.id, item.id === "company" ? subjects[0] : undefined, item.label)}
                className={`flex shrink-0 flex-col items-center justify-center px-2.5 py-2 text-[11px] border-r border-[#252A38]/40 lg:border-r-0 lg:border-b ${
                  active ? "bg-[#171A24] text-[#D8B878] font-medium" : "text-[#9A9FAE] hover:text-[#F2EFE8]"
                }`}
              >
                <span className="font-mono text-[11px]">{item.code}</span>
                <span className="mt-0.5">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Left Watchlist Panel (200-240px resizable) */}
        {leftPanelOpen && (
          <aside
            className="hidden lg:flex w-[var(--atlas-left-w)] shrink-0 flex-col border-r border-[#252A38] bg-[#07080D] relative"
            aria-label="Watchlist with sparklines"
          >
            <div className="flex items-center justify-between border-b border-[#252A38] px-3 py-2 text-[12px] text-[#9A9FAE]">
              <span className="font-medium text-[#F2EFE8]">Watchlist (NSE EOD)</span>
              <span className="font-mono">{watchlistQuotes.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#252A38]/60">
              {publicMode ? (
                <div className="p-3 text-[12px] text-[#E6A447]">Watchlist prices paused in PUBLIC mode.</div>
              ) : watchlistQuotes.map((w) => {
                const selected = stage === "company" && subjects[0] === w.isin;
                return (
                  <button
                    key={w.isin}
                    type="button"
                    onClick={() => setStage("company", w.isin, w.symbol)}
                    className={`flex w-full items-center justify-between px-2.5 py-2 text-left text-[13px] ${selected ? "bg-[#171A24] border-l-2 border-l-[#D8B878]" : "hover:bg-[#11131B]"}`}
                  >
                    <div>
                      <div className="font-mono text-[12px] font-medium text-[#F2EFE8]">{w.symbol}</div>
                      <div className={`font-mono text-[12px] ${w.chgPct >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
                        {w.chgPct >= 0 ? "+" : ""}{w.chgPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MiniSparkline points={w.closes} up={w.chgPct >= 0} />
                      <span className="font-mono text-[12px] text-[#F2EFE8]">{w.lastPrice.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div onMouseDown={startResize("left")} className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[#D8B878]/50" />
          </aside>
        )}

        {/* Center Main Working Pane + Resizable Bottom Dock */}
        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
          <main className="flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-4">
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

          {/* Resizable / Collapsible Bottom Dock */}
          {bottomDockOpen && (
            <div className="hidden lg:flex h-[var(--atlas-dock-h)] shrink-0 flex-col border-t border-[#252A38] bg-[#11131B] relative">
              <div onMouseDown={startResize("bottom")} className="absolute left-0 right-0 top-0 h-1 cursor-row-resize hover:bg-[#D8B878]/50" />
              <div className="flex items-center justify-between border-b border-[#252A38] px-3 py-1 text-[12px]">
                <div className="flex gap-1">
                  {(["events", "news", "matches", "notes"] as BottomDockTab[]).map((tab) => (
                    <button key={tab} type="button" onClick={() => setBottomDockTab(tab)} className={`rounded-[2px] px-2 py-0.5 uppercase font-mono ${bottomDockTab === tab ? "bg-[#171A24] text-[#D8B878]" : "text-[#9A9FAE] hover:text-[#F2EFE8]"}`}>
                      {tab}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[#9A9FAE]">91 NSE Sessions Loaded · Read-Only</span>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-2 text-[12px]">
                {(bottomDockTab === "events" || bottomDockTab === "news") && (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {dockNews.map((n, i) => (
                      <a key={i} href={n.link} target="_blank" rel="noreferrer" className="truncate text-[#F2EFE8] hover:text-[#D8B878]">
                        <span className="font-mono text-[#D8B878]">[{n.source}]</span> {n.title}
                      </a>
                    ))}
                  </div>
                )}
                {bottomDockTab === "matches" && (
                  <div className="flex items-center justify-between text-[#9A9FAE]">
                    <span>Run opportunity conditions in Screener or check active Theses under Theses rail.</span>
                    <button type="button" onClick={() => setStage("radar")} className="text-[#D8B878] hover:underline">Go to Screener →</button>
                  </div>
                )}
                {bottomDockTab === "notes" && (
                  <textarea value={dockNotes} onChange={(e) => setDockNotes(e.target.value)} className="h-full w-full resize-none bg-[#07080D] p-2 font-mono text-[12px] text-[#F2EFE8] focus:outline-none" />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Context Panel: ATLAS Read + Ask ATLAS Intelligence (300-360px resizable) */}
        {rightPanelOpen && (
          <aside
            className="flex w-full shrink-0 flex-col border-t border-[#252A38] bg-[#11131B] lg:w-[var(--atlas-right-w)] lg:border-t-0 lg:border-l relative"
            data-testid="evidence-drawer"
            aria-label="ATLAS Read and Evidence Context"
          >
            <div onMouseDown={startResize("right")} className="hidden lg:block absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-[#D8B878]/50" />
            <div className="flex items-center justify-between border-b border-[#252A38] px-3 py-2">
              <h2 className="font-display text-base font-medium text-[#F2EFE8]">ATLAS Read & AI</h2>
              <button type="button" onClick={() => setRightPanelOpen(false)} className="rounded-[2px] border border-[#252A38] px-1.5 py-0.5 text-[12px] text-[#9A9FAE]">Close</button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[13px]">
              {/* Context-Aware Empirical ATLAS Read (atlas-terminal.html section) */}
              {!publicMode && atlasRead?.ready && (
                <section className="border-b border-[#252A38] pb-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[12px] text-[#D8B878]">{atlasRead.symbol} ({atlasRead.asOfDate})</span>
                    <StatusBadge status="eod" label={`${atlasRead.barsCount} bars`} />
                  </div>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-[12px] font-mono">
                    <dt className="font-sans text-[#9A9FAE]">Trend</dt><dd className="text-[#F2EFE8]">{atlasRead.trend}</dd>
                    <dt className="font-sans text-[#9A9FAE]">RSI 14</dt><dd className="text-[#F2EFE8]">{atlasRead.rsi14}</dd>
                    <dt className="font-sans text-[#9A9FAE]">14D ATR %</dt><dd className="text-[#F2EFE8]">{atlasRead.avgRange14Pct}%</dd>
                    <dt className="font-sans text-[#9A9FAE]">Vol vs 20D Avg</dt><dd className="text-[#F2EFE8]">{atlasRead.volumeVs20dAvg ? `${atlasRead.volumeVs20dAvg}×` : "—"}</dd>
                    <dt className="font-sans text-[#9A9FAE]">20D High / Low</dt><dd className="text-[#F2EFE8]">{atlasRead.high20d} / {atlasRead.low20d}</dd>
                  </dl>

                  {atlasRead.whatFollowedSimilarDays ? (
                    <div className="mt-2 border-t border-[#252A38]/60 pt-2">
                      <div className="text-[12px] font-medium text-[#D8B878]">What followed similar days</div>
                      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-y-1 text-[12px] font-mono">
                        <dt className="font-sans text-[#9A9FAE]">Similar days found</dt><dd>{atlasRead.whatFollowedSimilarDays.similarDaysFound}</dd>
                        <dt className="font-sans text-[#9A9FAE]">Higher 5 days later</dt><dd className="text-[#8FB4FF]">{atlasRead.whatFollowedSimilarDays.higher5DaysLaterPct}%</dd>
                        <dt className="font-sans text-[#9A9FAE]">All days higher</dt><dd>{atlasRead.whatFollowedSimilarDays.allDaysHigherPct}%</dd>
                        <dt className="font-sans text-[#9A9FAE]">Median 5D outcome</dt><dd>{atlasRead.whatFollowedSimilarDays.medianOutcomePct}%</dd>
                        <dt className="font-sans text-[#9A9FAE]">8-in-10 range</dt><dd>{atlasRead.whatFollowedSimilarDays.p10OutcomePct}% to {atlasRead.whatFollowedSimilarDays.p90OutcomePct}%</dd>
                      </dl>
                      <p className="mt-1 text-[11px] leading-snug text-[#9A9FAE]">{atlasRead.whatFollowedSimilarDays.caveat}</p>
                    </div>
                  ) : atlasRead.insufficientSimilarReason && (
                    <p className="text-[11px] text-[#E6A447]">{atlasRead.insufficientSimilarReason}</p>
                  )}
                </section>
              )}

              {/* Ask ATLAS Query Box + Quick Chips */}
              <form onSubmit={(e) => { e.preventDefault(); if (aiPrompt.trim()) handleAskAi(aiPrompt.trim()); }} className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1">
                    {(["en", "hi", "hinglish"] as const).map((lc) => (
                      <button key={lc} type="button" onClick={() => setAiLang(lc)} className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[11px] uppercase ${aiLang === lc ? "bg-[#D8B878] text-[#07080D]" : "border border-[#252A38] text-[#9A9FAE]"}`}>{lc}</button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-[#9A9FAE]">Chip: {subjects[0]}</span>
                </div>
                <div className="flex gap-1.5">
                  <input value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} data-testid="ai-drawer-input" placeholder="Ask why it moved, risks, or compare…" className="flex-1 rounded-[3px] border border-[#252A38] bg-[#07080D] px-2 py-1.5 text-[13px] text-[#F2EFE8]" />
                  <InstrumentButton size="sm" variant="primary" type="submit" disabled={aiLoading}>{aiLoading ? "…" : "Ask"}</InstrumentButton>
                </div>
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {["Today's behaviour", "Weekly view", "Compare Nifty", "Risks"].map((chip) => (
                    <button key={chip} type="button" onClick={() => handleAskAi(`${chip} for ${subjects[0]}`)} className="rounded-[2px] border border-[#252A38] bg-[#07080D] px-1.5 py-0.5 text-[#9A9FAE] hover:border-[#D8B878] hover:text-[#F2EFE8]">
                      {chip}
                    </button>
                  ))}
                </div>
              </form>

              {aiLoading && <div className="font-mono text-[12px] text-[#D8B878]">Querying tool pack & verifying numbers…</div>}

              {aiReport && sr && (
                <div className="space-y-2 text-[12px]" data-testid="ai-structured-report">
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge status={aiReport.modelMode === "GEMINI_LIVE" || aiReport.modelMode === "OLLAMA_LIVE" ? "live" : "eod"} label={aiReport.modelMode || "TOOLS"} />
                    <StatusBadge status={aiReport.unmatchedNumbersCheck?.passed ? "live" : "unavailable"} label={aiReport.unmatchedNumbersCheck?.passed ? "Grounded" : "Flagged"} />
                    {aiReport.costEstimate && <span className="font-mono text-[#9A9FAE]">Est ₹{aiReport.costEstimate.inr}</span>}
                  </div>
                  {sr.facts && sr.facts.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5"><div className="font-medium text-[#8FB4FF]">1. Facts</div>{sr.facts.map((f, i) => <p key={i} className="text-[#F2EFE8]">• {f}</p>)}</div>
                  )}
                  {sr.interpretation && sr.interpretation.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5"><div className="font-medium text-[#D8B878]">2. Interpretation & Strength</div>{sr.interpretation.map((f, i) => <p key={i} className="text-[#F2EFE8]">• {f}</p>)}</div>
                  )}
                  {sr.conflictingEvidence && sr.conflictingEvidence.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5"><div className="font-medium text-[#E6A447]">3. Evidence Against</div>{sr.conflictingEvidence.map((f, i) => <p key={i} className="text-[#9A9FAE]">• {f}</p>)}</div>
                  )}
                  {sr.missingData && sr.missingData.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5"><div className="font-medium text-[#9A9FAE]">4. Missing Data</div>{sr.missingData.map((f, i) => <p key={i} className="text-[#9A9FAE]">• {f}</p>)}</div>
                  )}
                  {sr.risks && sr.risks.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5"><div className="font-medium text-[#E8786B]">5. Risks</div>{sr.risks.map((f, i) => <p key={i} className="text-[#F2EFE8]">• {f}</p>)}</div>
                  )}
                  {sr.sourcesWithDates && sr.sourcesWithDates.length > 0 && (
                    <div className="border-t border-[#252A38] pt-1.5 text-[#9A9FAE]">
                      <span className="text-[#D8B878]">6. Sources: </span>
                      {sr.sourcesWithDates.map((s) => typeof s === "string" ? s : `${(s as { source?: string; as_of?: string }).source} (${(s as { as_of?: string }).as_of})`).join(" · ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      <CommandBar onAskAi={(q) => handleAskAi(q)} />
    </div>
  );
}
