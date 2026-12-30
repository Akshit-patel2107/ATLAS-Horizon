"use client";

import { create } from "zustand";

export type FocusStageKind =
  | "today"
  | "universe"
  | "company"
  | "radar"
  | "derivatives"
  | "portfolio"
  | "replay"
  | "research"
  | "paper"
  | "intelligence"
  | "settings";

export type CompanyLens = "Price" | "Business" | "Events" | "Derivatives" | "Risk";
export type DepthMode = "beginner" | "pro";

export interface TrailStep {
  id: string;
  stage: FocusStageKind;
  subject: string;
  label: string;
  lens: CompanyLens;
  timestamp: string;
}

interface AtlasWorkspaceState {
  stage: FocusStageKind;
  subjects: string[]; // up to 3 in split compare
  compareMode: boolean;
  lens: CompanyLens;
  depth: DepthMode;
  publicMode: boolean;
  commandOpen: boolean;
  evidenceOpen: boolean;
  trail: TrailStep[];
  token: string | null;
  user: { id: string; email: string; fullName: string } | null;

  setStage: (stage: FocusStageKind, subject?: string, label?: string) => void;
  setLens: (lens: CompanyLens) => void;
  setDepth: (depth: DepthMode) => void;
  setPublicMode: (v: boolean) => void;
  setCommandOpen: (v: boolean) => void;
  setEvidenceOpen: (v: boolean) => void;
  setCompareSubject: (index: number, subject: string) => void;
  toggleCompareMode: () => void;
  setAuth: (token: string | null, user: { id: string; email: string; fullName: string } | null) => void;
  jumpToTrail: (step: TrailStep) => void;
  hydrateTrail: (steps: TrailStep[]) => void;
}

const DEFAULT_ISIN = "INE002A01018"; // RELIANCE (NSE/BSE official)

export const useAtlasStore = create<AtlasWorkspaceState>((set) => ({
  stage: "today",
  subjects: [DEFAULT_ISIN],
  compareMode: false,
  lens: "Price",
  depth: "beginner",
  publicMode: false,
  commandOpen: false,
  evidenceOpen: false,
  trail: [
    {
      id: "init-today",
      stage: "today",
      subject: "NIFTY 50",
      label: "Market Today",
      lens: "Price",
      timestamp: new Date().toISOString(),
    },
  ],
  token: null,
  user: null,

  setStage: (stage, subject, label) =>
    set((s) => {
      const nextSubj = subject || s.subjects[0] || DEFAULT_ISIN;
      const nextSubjects = s.compareMode ? [nextSubj, ...s.subjects.slice(1, 3)] : [nextSubj];
      const nextLabel = label || (stage === "today" ? "Market Today" : nextSubj);
      const step: TrailStep = {
        id: `${stage}-${nextSubj}-${Date.now()}`,
        stage,
        subject: nextSubj,
        label: nextLabel,
        lens: s.lens,
        timestamp: new Date().toISOString(),
      };
      const prevTop = s.trail[0];
      const deduped =
        prevTop && prevTop.stage === step.stage && prevTop.subject === step.subject
          ? s.trail
          : [step, ...s.trail].slice(0, 8);
      return {
        stage,
        subjects: nextSubjects,
        trail: deduped,
      };
    }),

  setLens: (lens) => set({ lens }),
  setDepth: (depth) => set({ depth }),
  setPublicMode: (publicMode) => set({ publicMode }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  setEvidenceOpen: (evidenceOpen) => set({ evidenceOpen }),

  setCompareSubject: (index, subject) =>
    set((s) => {
      const next = [...s.subjects];
      next[index] = subject;
      return { subjects: next.slice(0, 3) };
    }),

  toggleCompareMode: () =>
    set((s) => ({
      compareMode: !s.compareMode,
      subjects: !s.compareMode && s.subjects.length === 1 ? [s.subjects[0], "INE467B01029"] : s.subjects.slice(0, 1),
    })),

  setAuth: (token, user) => set({ token, user }),

  jumpToTrail: (step) =>
    set((s) => ({
      stage: step.stage,
      subjects: step.stage === "company" ? [step.subject, ...s.subjects.slice(1, 3)] : s.subjects,
      lens: step.lens,
    })),

  hydrateTrail: (steps) => set({ trail: steps.slice(0, 8) }),
}));
