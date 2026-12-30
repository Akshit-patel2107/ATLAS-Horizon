"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { AIQueryResponse } from "@atlas/contracts";
import { AtlasLogo, InstrumentButton, StatusBadge } from "@atlas/ui";
import { atlasApi } from "@/lib/api";
import { useAtlasStore, type FocusStageKind } from "@/lib/store";
import { CommandBar } from "@/components/CommandBar";
import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { CompanyWorkspace } from "@/components/CompanyWorkspace";
import { DerivativesStage, RadarStage, ReplayStage, TodayStage, UniverseStage } from "@/components/MarketsAndDerivativesStages";
import { IntelligenceStage, PaperTradingStage, PortfolioStage, ResearchStage, SettingsStage } from "@/components/PortfolioResearchAndSettings";

const FOCUS_TABS: { id: FocusStageKind; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "universe", label: "Universe" },
  { id: "company", label: "Company" },
  { id: "radar", label: "Radar" },
  { id: "derivatives", label: "Derivatives" },
  { id: "portfolio", label: "Portfolio" },
  { id: "replay", label: "Replay" },
  { id: "research", label: "Research" },
  { id: "paper", label: "Paper Desk" },
  { id: "intelligence", label: "Intelligence" },
  { id: "settings", label: "Settings" },
];

export function InvestigationCanvas({ initialTicker, initialStage }: { initialTicker?: string; initialStage?: string }) {
  const {
    stage,
    subjects,
    lens,
    depth,
    setDepth,
    publicMode,
    setPublicMode,
    setStage,
    setCommandOpen,
    evidenceOpen,
    setEvidenceOpen,
    trail,
    jumpToTrail,
    token,
    user,
  } = useAtlasStore();

  const [aiReport, setAiReport] = useState<AIQueryResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [saveTrailMsg, setSaveTrailMsg] = useState("");

  useEffect(() => {
    atlasApi
      .mode()
      .then((m) => setPublicMode(m.publicMode))
      .catch(() => {});
  }, [setPublicMode]);

  useEffect(() => {
    if (initialTicker) {
      setStage("company", initialTicker, initialTicker);
    } else if (initialStage && FOCUS_TABS.some((t) => t.id === initialStage)) {
      setStage(initialStage as FocusStageKind);
    }
  }, [initialTicker, initialStage, setStage]);

  const handleAskAi = async (query: string, language?: string) => {
    setEvidenceOpen(true);
    setAiLoading(true);
    try {
      const res = await atlasApi.aiQuery(query, language, token, subjects[0]);
      setAiReport(res);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveTrail = async () => {
    if (!token) {
      setStage("settings", undefined, "Sign In to Save Trail");
      return;
    }
    const label = `${stage}:${subjects[0] || "NIFTY"} (${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })})`;
    await atlasApi.saveTrail(token, {
      title: label,
      steps: trail.map((t) => ({ stage: t.stage, subject: t.subject, label: t.label, lens: t.lens, timestamp: t.timestamp })),
      notes: "",
    });
    setSaveTrailMsg("Saved");
    setTimeout(() => setSaveTrailMsg(""), 2000);
  };

  return (
    <div className="min-h-screen bg-[#07080D] text-[#F2EFE8]" data-testid="atlas-app-shell">
      {/* Slim Top Command Header — Zero left sidebar, zero card grids */}
      <header className="sticky top-0 z-30 border-b border-[#252A38] bg-[#07080D]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:opacity-90" aria-label="ATLAS Horizon Narrative">
              <AtlasLogo variant="wordmark" size={18} />
            </Link>
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              data-testid="command-palette-trigger"
              className="flex items-center gap-3 rounded-[6px] border border-[#252A38] bg-[#11131B] px-3 py-1.5 text-xs text-[#9A9FAE] hover:border-[#D8B878] hover:text-[#F2EFE8]"
            >
              <span>Search ISIN, NSE/BSE, Stage, or Ask ATLAS AI...</span>
              <kbd className="rounded bg-[#171A24] px-1.5 py-0.5 font-mono text-[10px] text-[#D8B878]">⌘K</kbd>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Depth Toggle */}
            <button
              type="button"
              onClick={() => setDepth(depth === "beginner" ? "pro" : "beginner")}
              className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 font-mono text-[11px] text-[#F2EFE8] hover:border-[#D8B878]"
              data-testid="depth-toggle"
            >
              Depth: <span className="text-[#D8B878]">{depth === "beginner" ? "Beginner" : "Pro"}</span>
            </button>

            {/* Public vs Personal Disclosure Toggle */}
            <button
              type="button"
              onClick={async () => {
                const res = await atlasApi.setMode(!publicMode);
                setPublicMode(res.publicMode);
              }}
              className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5"
              data-testid="mode-toggle"
            >
              <StatusBadge status={publicMode ? "PARTIAL" : "ACTIVE"} label={publicMode ? "PUBLIC LOCK" : "PERSONAL"} />
            </button>

            <InstrumentButton
              variant={evidenceOpen ? "primary" : "secondary"}
              onClick={() => setEvidenceOpen(!evidenceOpen)}
              data-testid="evidence-toggle"
            >
              Evidence & AI
            </InstrumentButton>

            <InstrumentButton variant="ghost" onClick={() => setStage("settings", undefined, "Settings")}>
              {user ? user.fullName : "Sign In"}
            </InstrumentButton>
          </div>
        </div>

        {/* Focus Stage Strip + Breadcrumb Investigation Trail */}
        <div className="border-t border-[#252A38]/70 bg-[#11131B]/80">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 overflow-x-auto px-4 py-1.5 sm:px-6">
            <nav aria-label="Focus Stages" className="flex items-center gap-1">
              {FOCUS_TABS.map((tab) => {
                const active = stage === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStage(tab.id, tab.id === "company" ? subjects[0] : undefined, tab.label)}
                    className={`whitespace-nowrap rounded-[4px] px-2.5 py-1 text-xs transition ${
                      active
                        ? "bg-[#171A24] font-medium text-[#D8B878] border border-[#D8B878]/40"
                        : "text-[#9A9FAE] hover:text-[#F2EFE8]"
                    }`}
                    data-testid={`stage-btn-${tab.id}`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="hidden items-center gap-2 xl:flex">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9A9FAE]">Trail:</span>
              {trail.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => jumpToTrail(t)}
                  className="max-w-[120px] truncate rounded border border-[#252A38] bg-[#07080D] px-2 py-0.5 font-mono text-[10px] text-[#9A9FAE] hover:border-[#D8B878] hover:text-[#F2EFE8]"
                >
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleSaveTrail}
                className="rounded border border-[#252A38] px-2 py-0.5 font-mono text-[10px] text-[#D8B878] hover:bg-[#171A24]"
              >
                {saveTrailMsg || "Save Trail"}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Focus Workspace Canvas */}
      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        {stage === "today" && <TodayStage onExplain={(q) => handleAskAi(q)} />}
        {stage === "universe" && <UniverseStage />}
        {stage === "company" && <CompanyWorkspace onExplain={(q) => handleAskAi(q)} />}
        {stage === "radar" && <RadarStage />}
        {stage === "derivatives" && <DerivativesStage />}
        {stage === "portfolio" && <PortfolioStage />}
        {stage === "replay" && <ReplayStage />}
        {stage === "research" && <ResearchStage />}
        {stage === "paper" && <PaperTradingStage />}
        {stage === "intelligence" && <IntelligenceStage onAskAi={(q) => handleAskAi(q)} />}
        {stage === "settings" && <SettingsStage />}
      </main>

      <footer className="mt-8 border-t border-[#252A38] px-4 py-4 text-center text-[11px] text-[#9A9FAE]">
        ATLAS Horizon · Obsidian Instrument · NSE/BSE UDiFF EOD & FO Bhavcopy (Personal Research Mode) · Zero Fake Data · Analytical summaries are never financial advice.
      </footer>

      <CommandBar onAskAi={(q) => handleAskAi(q)} />
      <EvidenceDrawer activeReport={aiReport} loading={aiLoading} onSubmitQuery={handleAskAi} />
    </div>
  );
}
