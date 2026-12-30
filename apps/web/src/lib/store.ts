"use client";

import { create } from "zustand";

export type FocusStageKind =
  | "today"
  | "universe"
  | "company"
  | "radar"
  | "derivatives"
  | "portfolio"
  | "theses"
  | "journal"
  | "forecast"
  | "research"
  | "replay"
  | "intelligence"
  | "settings";

export type CompanyLens = "Price" | "Business" | "Events" | "Derivatives" | "Risk";
export type DepthMode = "beginner" | "pro";
export type BottomDockTab = "events" | "news" | "matches" | "notes";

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
  rightPanelOpen: boolean;
  leftPanelOpen: boolean;
  bottomDockOpen: boolean;
  bottomDockTab: BottomDockTab;
  leftPanelWidth: number;
  rightPanelWidth: number;
  bottomDockHeight: number;
  pinnedWatchlist: string[];
  trail: TrailStep[];
  token: string | null;
  user: { id: string; email: string; fullName: string } | null;

  setStage: (stage: FocusStageKind, subject?: string, label?: string) => void;
  setLens: (lens: CompanyLens) => void;
  setDepth: (depth: DepthMode) => void;
  setPublicMode: (v: boolean) => void;
  setCommandOpen: (v: boolean) => void;
  setRightPanelOpen: (v: boolean) => void;
  setLeftPanelOpen: (v: boolean) => void;
  setBottomDockOpen: (v: boolean) => void;
  setBottomDockTab: (tab: BottomDockTab) => void;
  setLayoutSizes: (sizes: { leftPanelWidth?: number; rightPanelWidth?: number; bottomDockHeight?: number }) => void;
  togglePinWatchlist: (isin: string) => void;
  setCompareSubject: (index: number, subject: string) => void;
  toggleCompareMode: () => void;
  setAuth: (token: string | null, user: { id: string; email: string; fullName: string } | null) => void;
  jumpToTrail: (step: TrailStep) => void;
  hydrateFromStorage: () => void;
}

const DEFAULT_ISIN = "INE002A01018"; // RELIANCE
const DEFAULT_WATCHLIST = [
  "INE002A01018", // RELIANCE
  "INE467B01029", // TCS
  "INE040A01034", // HDFCBANK
  "INE009A01021", // INFY
  "INE090A01021", // ICICIBANK
  "INE062A01020", // SBIN
  "INE397D01024", // BHARTIARTL
  "INE154A01025", // ITC
];

export const useAtlasStore = create<AtlasWorkspaceState>((set) => ({
  stage: "today",
  subjects: [DEFAULT_ISIN],
  compareMode: false,
  lens: "Price",
  depth: "pro",
  publicMode: false,
  commandOpen: false,
  rightPanelOpen: true,
  leftPanelOpen: false,
  bottomDockOpen: false,
  bottomDockTab: "events",
  leftPanelWidth: 204,
  rightPanelWidth: 320,
  bottomDockHeight: 156,
  pinnedWatchlist: DEFAULT_WATCHLIST,
  trail: [
    {
      id: "init-today",
      stage: "today",
      subject: "IDX:NIFTY50",
      label: "Today",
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
      const nextLabel = label || stage;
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
        prevTop && prevTop.stage === step.stage && (stage !== "company" || prevTop.subject === step.subject)
          ? s.trail
          : [step, ...s.trail].slice(0, 8);
      return { stage, subjects: nextSubjects, trail: deduped };
    }),

  setLens: (lens) => set({ lens }),
  setDepth: (depth) => set({ depth }),
  setPublicMode: (publicMode) => set({ publicMode }),
  setCommandOpen: (commandOpen) => set({ commandOpen }),
  setRightPanelOpen: (rightPanelOpen) => set({ rightPanelOpen }),
  setLeftPanelOpen: (leftPanelOpen) => set({ leftPanelOpen }),
  setBottomDockOpen: (bottomDockOpen) => set({ bottomDockOpen }),
  setBottomDockTab: (bottomDockTab) => set({ bottomDockTab }),

  setLayoutSizes: (sizes) =>
    set((s) => {
      const next = {
        leftPanelWidth: sizes.leftPanelWidth ?? s.leftPanelWidth,
        rightPanelWidth: sizes.rightPanelWidth ?? s.rightPanelWidth,
        bottomDockHeight: sizes.bottomDockHeight ?? s.bottomDockHeight,
      };
      try {
        localStorage.setItem("atlas_layout_v2", JSON.stringify(next));
      } catch {}
      return next;
    }),

  togglePinWatchlist: (isin) =>
    set((s) => {
      const exists = s.pinnedWatchlist.includes(isin);
      const next = exists ? s.pinnedWatchlist.filter((x) => x !== isin) : [isin, ...s.pinnedWatchlist];
      try {
        localStorage.setItem("atlas_watchlist_v2", JSON.stringify(next));
      } catch {}
      return { pinnedWatchlist: next };
    }),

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

  hydrateFromStorage: () => {
    try {
      const lay = localStorage.getItem("atlas_layout_v2");
      const wl = localStorage.getItem("atlas_watchlist_v2");
      set((s) => ({
        ...(lay ? JSON.parse(lay) : {}),
        ...(wl ? { pinnedWatchlist: JSON.parse(wl) } : {}),
        leftPanelWidth: s.leftPanelWidth,
      }));
    } catch {}
  },
}));
