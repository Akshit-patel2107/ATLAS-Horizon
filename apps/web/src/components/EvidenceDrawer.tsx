"use client";

import React, { useState } from "react";
import type { AIQueryResponse } from "@atlas/contracts";
import { InstrumentButton, StatusBadge } from "@atlas/ui";
import { atlasApi } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

export interface EvidenceDrawerProps {
  activeReport: AIQueryResponse | null;
  loading: boolean;
  onSubmitQuery: (query: string, language?: string) => void;
}

export function EvidenceDrawer({ activeReport, loading, onSubmitQuery }: EvidenceDrawerProps) {
  const { rightPanelOpen: evidenceOpen, setRightPanelOpen: setEvidenceOpen, subjects, depth } = useAtlasStore();
  const [prompt, setPrompt] = useState("");
  const [lang, setLang] = useState<"en" | "hi" | "gu" | "hinglish">("en");

  if (!evidenceOpen) return null;

  const sr = activeReport?.structuredReport as
    | {
        facts?: string[];
        interpretation?: string[];
        conflictingEvidence?: string[];
        missingData?: string[];
        risks?: string[];
        sourcesWithDates?: string[];
        confidence?: string;
      }
    | undefined;

  return (
    <aside
      aria-label="ATLAS Evidence & Source Drawer"
      data-testid="evidence-drawer"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[440px] flex-col border-l border-[#252A38] bg-[#11131B] text-[#F2EFE8] shadow-[0_0_40px_rgba(0,0,0,0.65)]"
    >
      <div className="flex items-center justify-between border-b border-[#252A38] px-4 py-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D8B878]">Evidence & ATLAS AI</p>
          <p className="text-xs text-[#9A9FAE]">Context: {subjects[0] || "Market"} · Tool-grounded output</p>
        </div>
        <button
          type="button"
          onClick={() => setEvidenceOpen(false)}
          className="rounded-[4px] border border-[#252A38] px-2 py-1 text-xs text-[#9A9FAE] hover:text-[#F2EFE8]"
        >
          Close
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!prompt.trim()) return;
          onSubmitQuery(prompt.trim(), lang);
        }}
        className="border-b border-[#252A38] p-4"
      >
        <div className="mb-2 flex items-center gap-1.5">
          {(["en", "hi", "gu", "hinglish"] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`rounded-[4px] px-2 py-0.5 font-mono text-[10px] uppercase ${
                lang === code ? "bg-[#D8B878] text-[#07080D]" : "border border-[#252A38] text-[#9A9FAE]"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask why NSE moved, RSI, F&O PCR, portfolio risk..."
            className="w-full rounded-[6px] border border-[#252A38] bg-[#07080D] px-3 py-2 text-xs text-[#F2EFE8] placeholder:text-[#9A9FAE] focus:border-[#D8B878] focus:outline-none"
            data-testid="ai-drawer-input"
          />
          <InstrumentButton type="submit" disabled={loading}>
            {loading ? "..." : "Verify"}
          </InstrumentButton>
        </div>
      </form>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {depth === "beginner" && (
          <div className="rounded-[6px] border border-[#252A38] bg-[#171A24] p-3 text-[#9A9FAE]">
            <p className="mb-1 font-medium text-[#F2EFE8]">Beginner Reading Guide</p>
            <p>
              ATLAS separates <span className="text-[#8FB4FF]">Facts</span> (direct numbers from NSE/BSE or tools),{" "}
              <span className="text-[#D8B878]">Interpretations</span>,{" "}
              <span className="text-[#E6A447]">Missing Data</span> (never guessed), and <span className="text-[#E8786B]">Risks</span>.
            </p>
          </div>
        )}

        {!activeReport && !loading && (
          <div className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-4 text-[#9A9FAE]">
            Ask any research question or click <strong className="text-[#D8B878]">Explain / Verify</strong> inside any instrument lens.
            Every claim links back to dated deterministic tool outputs.
          </div>
        )}

        {loading && (
          <div className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-4 font-mono text-xs text-[#D8B878]">
            Retrieving tool outputs and verifying numerical grounding...
          </div>
        )}

        {activeReport && sr && (
          <div className="space-y-3" data-testid="ai-structured-report">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={activeReport.modelMode === "OLLAMA_LIVE" ? "FRESH" : "EOD"} label={activeReport.modelMode} />
              <StatusBadge
                status={activeReport.unmatchedNumbersCheck?.passed ? "VERIFIED" : "PARTIAL"}
                label={activeReport.unmatchedNumbersCheck?.passed ? "Numbers Grounded" : "Unverified Num Flag"}
              />
              {sr.confidence && <StatusBadge status="ACTIVE" label={`Confidence: ${sr.confidence}`} />}
            </div>

            {sr.facts && sr.facts.length > 0 && (
              <section className="rounded-[6px] border border-[#252A38] bg-[#171A24] p-3">
                <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#8FB4FF]">Verified Facts</h4>
                <ul className="space-y-1 text-[#F2EFE8]">
                  {sr.facts.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </section>
            )}

            {sr.interpretation && sr.interpretation.length > 0 && (
              <section className="rounded-[6px] border border-[#252A38] bg-[#171A24] p-3">
                <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#D8B878]">Interpretation</h4>
                <ul className="space-y-1 text-[#F2EFE8]">
                  {sr.interpretation.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </section>
            )}

            {sr.conflictingEvidence && sr.conflictingEvidence.length > 0 && (
              <section className="rounded-[6px] border border-[#252A38] bg-[#171A24] p-3">
                <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#E6A447]">Conflicting Evidence</h4>
                <ul className="space-y-1 text-[#9A9FAE]">
                  {sr.conflictingEvidence.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </section>
            )}

            {sr.missingData && sr.missingData.length > 0 && (
              <section className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3">
                <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9A9FAE]">Missing Data (Honest Gaps)</h4>
                <ul className="space-y-1 text-[#9A9FAE]">
                  {sr.missingData.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </section>
            )}

            {sr.risks && sr.risks.length > 0 && (
              <section className="rounded-[6px] border border-[#E8786B]/30 bg-[#171A24] p-3">
                <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#E8786B]">Risks & Disclaimers</h4>
                <ul className="space-y-1 text-[#F2EFE8]">
                  {sr.risks.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </section>
            )}

            {sr.sourcesWithDates && sr.sourcesWithDates.length > 0 && (
              <section className="border-t border-[#252A38] pt-2 text-[11px] text-[#9A9FAE]">
                <span className="font-mono uppercase text-[#D8B878]">Sources: </span>
                {sr.sourcesWithDates
                  .map((item) => {
                    if (typeof item === "string") return item;
                    const obj = item as { source?: string; timestamp?: string };
                    return `${obj.source || "Verified source"}${obj.timestamp ? ` (${obj.timestamp})` : ""}`;
                  })
                  .join(" · ")}
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
