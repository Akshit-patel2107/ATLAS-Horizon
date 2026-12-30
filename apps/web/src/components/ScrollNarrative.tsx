"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import tourData from "@/data/historicalTourData.json";
import { AtlasChart } from "@atlas/charts";
import { AtlasLogo, FreshnessBadge } from "@atlas/ui";
import { formatIndianGrouping, formatPercentChange } from "@atlas/shared";
import type { CandlePayload, Instrument } from "@atlas/contracts";
import { Beacon, type CanvasIntent } from "./Beacon";

const DEFAULT_INSTRUMENTS: Instrument[] = [
  {
    instrumentId: "NSE:IDX:NIFTY50",
    exchange: "NSE",
    symbol: "NIFTY50",
    tradingSymbol: "NIFTY 50",
    name: "NIFTY 50 Index",
    instrumentType: "IDX",
    sector: "Broad Market",
    lotSize: 75,
    tickSize: 0.05,
    currency: "INR",
    status: "ACTIVE",
  },
  {
    instrumentId: "NSE:EQ:RELIANCE",
    exchange: "NSE",
    symbol: "RELIANCE",
    tradingSymbol: "RELIANCE-EQ",
    name: "Reliance Industries Ltd",
    instrumentType: "EQ",
    sector: "Energy",
    lotSize: 250,
    tickSize: 0.05,
    currency: "INR",
    status: "ACTIVE",
  },
  {
    instrumentId: "NSE:EQ:TCS",
    exchange: "NSE",
    symbol: "TCS",
    tradingSymbol: "TCS-EQ",
    name: "Tata Consultancy Services Ltd",
    instrumentType: "EQ",
    sector: "Information Technology",
    lotSize: 175,
    tickSize: 0.05,
    currency: "INR",
    status: "ACTIVE",
  },
];

const STAGE_ANCHORS = [
  { id: "stage-0", label: "0 · Arrival", range: [0, 0.08] },
  { id: "stage-1", label: "1 · First Candle", range: [0.08, 0.22] },
  { id: "stage-2", label: "2 · Volume", range: [0.22, 0.36] },
  { id: "stage-3", label: "3 · Indicators", range: [0.36, 0.5] },
  { id: "stage-4", label: "4 · Breadth", range: [0.5, 0.64] },
  { id: "stage-5", label: "5 · Derivatives", range: [0.64, 0.78] },
  { id: "stage-6", label: "6 · Resolution", range: [0.78, 1.0] },
];

export function ScrollNarrative() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);
  const [progress, setProgress] = useState(0);
  const [activeStage, setActiveStage] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredStrike, setHoveredStrike] = useState<(typeof tourData.optionChain.strikes)[number] | null>(null);

  // Detect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        setProgress(1);
        setActiveStage(6);
      }
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Passive scroll listener + single rAF loop
  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;

    const onScroll = () => {
      const el = containerRef.current;
      if (!el) return;
      const maxScroll = Math.max(1, el.scrollHeight - window.innerHeight);
      targetProgressRef.current = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    };

    const tick = () => {
      const diff = targetProgressRef.current - smoothProgressRef.current;
      if (Math.abs(diff) > 0.0005) {
        smoothProgressRef.current += diff * 0.16;
        setProgress(smoothProgressRef.current);
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    rafId = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  // IntersectionObserver for stage milestones
  useEffect(() => {
    if (reducedMotion) return;
    const observers: IntersectionObserver[] = [];
    STAGE_ANCHORS.forEach((st, idx) => {
      const node = document.getElementById(st.id);
      if (!node) return;
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) setActiveStage(idx);
          });
        },
        { threshold: 0.35 }
      );
      obs.observe(node);
      observers.push(obs);
    });
    return () => observers.forEach((o) => o.disconnect());
  }, [reducedMotion]);

  // Pre-compute SVG geometry once for 20-bar and 60-bar views
  const geometry = useMemo(() => {
    const bars60 = tourData.daily60;
    const bars20 = bars60.slice(-20);
    const W = 880;
    const H = 260;
    const PAD_X = 24;
    const PAD_Y = 20;

    const buildSeries = (bars: typeof bars60) => {
      const minP = Math.min(...bars.map((b) => b.low));
      const maxP = Math.max(...bars.map((b) => b.high));
      const maxV = Math.max(1, ...bars.map((b) => b.volume));
      const span = Math.max(1, maxP - minP);
      const yScale = (p: number) => PAD_Y + ((maxP - p) / span) * (H - PAD_Y * 2);
      const step = (W - PAD_X * 2) / bars.length;

      const candles = bars.map((b, i) => {
        const cx = PAD_X + (i + 0.5) * step;
        const yHigh = yScale(b.high);
        const yLow = yScale(b.low);
        const yOpen = yScale(b.open);
        const yClose = yScale(b.close);
        const bodyTop = Math.min(yOpen, yClose);
        const bodyH = Math.max(2, Math.abs(yClose - yOpen));
        const bodyW = Math.max(4, step * 0.56);
        const volH = (b.volume / maxV) * 52;
        return {
          ...b,
          cx,
          yHigh,
          yLow,
          bodyTop,
          bodyH,
          bodyW,
          volH,
          bull: b.close >= b.open,
        };
      });

      const makePath = (getter: (b: (typeof bars60)[number]) => number | null) => {
        let d = "";
        bars.forEach((b, i) => {
          const val = getter(b);
          if (val === null || val === undefined) return;
          const x = PAD_X + (i + 0.5) * step;
          const y = yScale(val);
          d += `${d ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)} `;
        });
        return d.trim();
      };

      const ema20Path = makePath((b) => b.ema20);
      const ema50Path = makePath((b) => b.ema50);

      // RSI & MACD sub-panel paths (height 72)
      const rsiPath = (() => {
        let d = "";
        bars.forEach((b, i) => {
          if (b.rsi14 === null || b.rsi14 === undefined) return;
          const x = PAD_X + (i + 0.5) * step;
          const y = 64 - (b.rsi14 / 100) * 56;
          d += `${d ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)} `;
        });
        return d.trim();
      })();

      const macdVals = bars.map((b) => b.macd ?? 0);
      const maxM = Math.max(1, ...macdVals.map((v) => Math.abs(v)));
      const macdPath = (() => {
        let d = "";
        bars.forEach((b, i) => {
          if (b.macd === null || b.macd === undefined) return;
          const x = PAD_X + (i + 0.5) * step;
          const y = 36 - (b.macd / maxM) * 28;
          d += `${d ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)} `;
        });
        return d.trim();
      })();

      return { W, H, minP, maxP, candles, ema20Path, ema50Path, rsiPath, macdPath };
    };

    return {
      v20: buildSeries(bars20),
      v60: buildSeries(bars60),
    };
  }, []);

  const stageProgress = (start: number, end: number) =>
    Math.max(0, Math.min(1, (progress - start) / (end - start)));

  const show60 = progress >= 0.44 || reducedMotion;
  const activeChart = show60 ? geometry.v60 : geometry.v20;
  const candleRevealCount =
    progress < 0.08
      ? 0
      : progress < 0.22
        ? Math.max(1, Math.ceil(stageProgress(0.08, 0.22) * activeChart.candles.length))
        : activeChart.candles.length;

  const volumeScale = progress < 0.22 ? 0 : stageProgress(0.22, 0.34);
  const crosshairPct = progress >= 0.22 && progress <= 0.38 ? stageProgress(0.22, 0.36) : null;
  const indicatorDashPct = progress < 0.36 ? 0 : stageProgress(0.36, 0.48);
  const subpanelReveal = progress >= 0.44;
  const breadthReveal = progress >= 0.5;
  const derivativesReveal = progress >= 0.64 && progress < 0.85;
  const resolved = progress >= 0.85 || reducedMotion;

  const lastBar = tourData.daily60[tourData.daily60.length - 1];
  const prevBar = tourData.daily60[tourData.daily60.length - 2];
  const sessionChgPct = ((lastBar.close - prevBar.close) / prevBar.close) * 100;

  const intradayCandles: CandlePayload[] = useMemo(
    () =>
      tourData.intraday5m.map((b) => ({
        timestamp: b.timestamp,
        timestampIst: b.timestampIst,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      })),
    []
  );

  const handleBeaconIntent = (intent: CanvasIntent) => {
    const params = new URLSearchParams();
    params.set("view", intent.view);
    if ("instrumentId" in intent && intent.instrumentId) params.set("instrument", intent.instrumentId);
    if (intent.view === "ai") params.set("q", intent.query);
    router.push(`/app?${params.toString()}`);
  };

  return (
    <div ref={containerRef} style={{ minHeight: reducedMotion ? "100vh" : "560vh", position: "relative" }}>
      {/* Sticky full-bleed stage */}
      <div
        style={{
          position: reducedMotion ? "relative" : "sticky",
          top: 0,
          minHeight: "100vh",
          width: "100%",
          backgroundColor: "var(--bg-primary)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "28px clamp(20px, 5vw, 72px) 96px",
          overflow: "hidden",
        }}
      >
        {/* Minimal top anchor: only appears once Stage 4+ or Resolved */}
        <header
          className="flex items-center justify-between"
          style={{
            opacity: progress > 0.06 || resolved ? 1 : 0,
            transition: "opacity var(--dur-standard) var(--ease-atlas)",
          }}
        >
          <div className="flex items-center gap-3">
            <AtlasLogo variant="wordmark" size={20} />
            <FreshnessBadge
              dataType="HISTORICAL"
              freshness="FRESH"
              source={tourData.attribution}
              timestamp={lastBar.timestamp}
            />
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
              {STAGE_ANCHORS[activeStage]?.label}
            </span>
            <button
              type="button"
              data-testid="enter-workspace-btn"
              onClick={() => router.push("/app?view=instrument&instrument=NSE:IDX:NIFTY50")}
              className="px-3.5 py-1.5 rounded-full text-xs cursor-pointer"
              style={{
                backgroundColor: "var(--bg-secondary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              Open Workspace →
            </button>
          </div>
        </header>

        {/* Central Narrative Canvas */}
        <main className="my-auto w-full max-w-6xl mx-auto">
          {/* STAGE 0: ARRIVAL */}
          {!resolved && progress < 0.14 && (
            <section
              aria-label="Stage 0 Arrival"
              className="text-center py-10"
              style={{
                opacity: progress < 0.08 ? 1 : Math.max(0, 1 - stageProgress(0.08, 0.14)),
                transition: "opacity var(--dur-standard) var(--ease-atlas)",
              }}
            >
              <h1
                className="font-editorial mx-auto"
                style={{
                  fontSize: "clamp(32px, 5vw, 60px)",
                  color: "var(--text-primary)",
                  fontWeight: 400,
                  maxWidth: "780px",
                }}
              >
                See the Market. Understand Everything.
              </h1>
              <div
                className="mx-auto my-6"
                style={{
                  height: "1px",
                  width: `${Math.min(280, 60 + progress * 2400)}px`,
                  backgroundColor: "var(--border)",
                  transition: "width var(--dur-micro) linear",
                }}
              />
              {/* Seed line */}
              <div
                className="mx-auto"
                style={{
                  width: "2px",
                  height: `${28 + stageProgress(0, 0.08) * 32}px`,
                  backgroundColor: "var(--accent)",
                }}
              />
              <p className="mt-6 text-xs" style={{ color: "var(--text-secondary)" }}>
                Scroll to unfold the 2026-12-29 NIFTY 50 session
              </p>
            </section>
          )}

          {/* STAGES 1–5: LIVE HISTORICAL SVG COMPOSITION */}
          {!resolved && progress >= 0.06 && (
            <section
              aria-label="Scroll-driven NIFTY 50 historical market composition"
              style={{
                transform: derivativesReveal ? "translateY(-18px) scale(0.96)" : "translateY(0) scale(1)",
                transition: "transform var(--dur-transform) var(--ease-atlas)",
              }}
            >
              {/* Stage 4: Market Breadth + 11 NIFTY Sectoral Tiles */}
              {breadthReveal && (
                <div
                  className="mb-5 pb-4"
                  style={{ borderBottom: "1px solid var(--border)" }}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-4 mb-3">
                    <div className="flex items-baseline gap-6 tabular-nums" style={{ fontSize: "13px" }}>
                      <span style={{ color: "var(--text-secondary)", letterSpacing: "0.06em" }}>BREADTH ({tourData.sessionDate})</span>
                      <span style={{ color: "var(--positive)", fontWeight: 600 }}>
                        Advances {tourData.breadth.advances}
                      </span>
                      <span style={{ color: "var(--negative)", fontWeight: 600 }}>
                        Declines {tourData.breadth.declines}
                      </span>
                      <span style={{ color: "var(--text-secondary)" }}>
                        Unchanged {tourData.breadth.unchanged} · Highs {tourData.breadth.newHighs} · Lows {tourData.breadth.newLows}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-11 gap-2">
                    {tourData.sectors.map((sec) => {
                      const pos = sec.changePercent >= 0;
                      return (
                        <div
                          key={sec.instrumentId}
                          className="atlas-sector-breathe px-2.5 py-2 rounded"
                          style={{
                            backgroundColor: pos
                              ? `rgba(57, 139, 120, ${0.08 + sec.rsScore * 0.22})`
                              : `rgba(217, 120, 104, ${0.08 + (1 - sec.rsScore) * 0.18})`,
                            border: "1px solid var(--border)",
                          }}
                        >
                          <div className="truncate" style={{ fontSize: "12px", fontWeight: 500, color: "var(--text-primary)" }}>
                            {sec.name.replace("NIFTY ", "").replace(" Index", "")}
                          </div>
                          <div
                            className="tabular-nums text-xs mt-0.5"
                            style={{ color: pos ? "var(--positive)" : "var(--negative)" }}
                          >
                            {formatPercentChange(sec.changePercent)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Instrument Callout */}
              <div className="flex flex-wrap items-baseline justify-between gap-4 mb-2">
                <div className="flex items-baseline gap-4">
                  <span style={{ fontSize: "14px", fontWeight: 600, letterSpacing: "0.06em" }}>
                    NIFTY 50 · NSE
                  </span>
                  <span className="tabular-nums" style={{ fontSize: "28px", fontWeight: 600 }}>
                    ₹{formatIndianGrouping(lastBar.close)}
                  </span>
                  <span
                    className="tabular-nums text-sm"
                    style={{ color: sessionChgPct >= 0 ? "var(--positive)" : "var(--negative)" }}
                  >
                    {formatPercentChange(sessionChgPct)}
                  </span>
                </div>
                <span className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {show60 ? "60 sessions" : "20 sessions"} · Session {lastBar.date}
                </span>
              </div>

              {/* Pre-computed SVG Chart (Candles + Volume + EMA 20/50 + Crosshair) */}
              <svg
                viewBox={`0 0 ${activeChart.W} ${activeChart.H + 64}`}
                className="w-full"
                style={{ maxHeight: "340px", overflow: "visible" }}
                role="img"
                aria-label="NIFTY 50 real historical OHLC candlestick and EMA chart"
              >
                {/* Right Price Axis */}
                {progress >= 0.24 && (
                  <g opacity={Math.min(1, stageProgress(0.24, 0.32))}>
                    <text x={activeChart.W - 4} y={24} textAnchor="end" fontSize="11" fill="#52645C">
                      {formatIndianGrouping(activeChart.maxP, 0)}
                    </text>
                    <text x={activeChart.W - 4} y={activeChart.H - 12} textAnchor="end" fontSize="11" fill="#52645C">
                      {formatIndianGrouping(activeChart.minP, 0)}
                    </text>
                    <line x1={24} y1={activeChart.H} x2={activeChart.W - 24} y2={activeChart.H} stroke="#B9D9CC" strokeWidth="1" />
                  </g>
                )}

                {/* Candles */}
                {activeChart.candles.slice(0, candleRevealCount).map((c) => {
                  const color = c.bull ? "#398B78" : "#D97868";
                  return (
                    <g key={c.date}>
                      <line x1={c.cx} y1={c.yHigh} x2={c.cx} y2={c.yLow} stroke={color} strokeWidth="1.4" />
                      <rect
                        x={c.cx - c.bodyW / 2}
                        y={c.bodyTop}
                        width={c.bodyW}
                        height={c.bodyH}
                        rx="1.5"
                        fill={color}
                      />
                      {/* Volume bars (Stage 2+) */}
                      {volumeScale > 0 && (
                        <rect
                          x={c.cx - c.bodyW / 2}
                          y={activeChart.H + 54 - c.volH * volumeScale}
                          width={c.bodyW}
                          height={c.volH * volumeScale}
                          fill={c.bull ? "rgba(57,139,120,0.35)" : "rgba(217,120,104,0.35)"}
                        />
                      )}
                    </g>
                  );
                })}

                {/* EMA 20 & EMA 50 stroke-dashoffset ribbons (Stage 3+) */}
                {indicatorDashPct > 0 && (
                  <g>
                    <path
                      d={activeChart.ema20Path}
                      fill="none"
                      stroke="#398B78"
                      strokeWidth="1.8"
                      strokeDasharray="1600"
                      strokeDashoffset={1600 * (1 - indicatorDashPct)}
                    />
                    <path
                      d={activeChart.ema50Path}
                      fill="none"
                      stroke="#E9B94D"
                      strokeWidth="1.8"
                      strokeDasharray="1600"
                      strokeDashoffset={1600 * (1 - indicatorDashPct)}
                    />
                  </g>
                )}

                {/* Scroll-scrubbed crosshair (Stage 2) */}
                {crosshairPct !== null && (
                  <line
                    x1={24 + crosshairPct * (activeChart.W - 48)}
                    y1={12}
                    x2={24 + crosshairPct * (activeChart.W - 48)}
                    y2={activeChart.H + 54}
                    stroke="#344B45"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}
              </svg>

              {/* Stage 3 Sub-panels: RSI(14) + MACD(12,26,9) */}
              {subpanelReveal && !derivativesReveal && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-3 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span style={{ color: "var(--text-secondary)" }}>RSI(14)</span>
                      <span className="tabular-nums font-medium">{lastBar.rsi14?.toFixed(2)}</span>
                    </div>
                    <svg viewBox={`0 0 ${activeChart.W} 72`} className="w-full h-14">
                      <line x1="24" y1="22" x2={activeChart.W - 24} y2="22" stroke="#B9D9CC" strokeDasharray="3 3" />
                      <line x1="24" y1="48" x2={activeChart.W - 24} y2="48" stroke="#B9D9CC" strokeDasharray="3 3" />
                      <path d={activeChart.rsiPath} fill="none" stroke="#398B78" strokeWidth="1.8" />
                    </svg>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span style={{ color: "var(--text-secondary)" }}>MACD(12, 26, 9)</span>
                      <span className="tabular-nums font-medium">{lastBar.macd?.toFixed(2)}</span>
                    </div>
                    <svg viewBox={`0 0 ${activeChart.W} 72`} className="w-full h-14">
                      <line x1="24" y1="36" x2={activeChart.W - 24} y2="36" stroke="#B9D9CC" strokeDasharray="3 3" />
                      <path d={activeChart.macdPath} fill="none" stroke="#344B45" strokeWidth="1.8" />
                    </svg>
                  </div>
                </div>
              )}

              {/* Stage 5: Derivatives Option Chain Waterfall */}
              {derivativesReveal && (
                <div className="mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-4">
                      <span style={{ fontSize: "13px", fontWeight: 600 }}>
                        OPTION CHAIN WATERFALL · {tourData.optionChain.expiry}
                      </span>
                      <span className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        PCR(OI) <strong>{tourData.optionChain.pcrOi}</strong> · Max Pain{" "}
                        <strong>₹{formatIndianGrouping(tourData.optionChain.maxPain, 0)}</strong>
                      </span>
                    </div>
                    <FreshnessBadge
                      dataType="SIMULATED"
                      freshness="FRESH"
                      source={tourData.optionChain.source}
                      timestamp={lastBar.timestamp}
                    />
                  </div>
                  <div className="space-y-1">
                    {tourData.optionChain.strikes.map((row) => {
                      const maxOi = Math.max(...tourData.optionChain.strikes.map((s) => Math.max(s.putOi, s.callOi)));
                      const putW = Math.round((row.putOi / maxOi) * 100);
                      const callW = Math.round((row.callOi / maxOi) * 100);
                      return (
                        <div
                          key={row.strike}
                          onMouseEnter={() => setHoveredStrike(row)}
                          className="grid items-center gap-3 py-0.5 cursor-pointer"
                          style={{ gridTemplateColumns: "1fr 78px 1fr", fontSize: "12px" }}
                        >
                          <div className="flex items-center justify-end gap-2">
                            <span className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                              {(row.putOi / 100000).toFixed(1)}L
                            </span>
                            <div
                              className="h-2 rounded-l-full"
                              style={{ width: `${putW}%`, backgroundColor: "rgba(57,139,120,0.6)" }}
                            />
                          </div>
                          <div className="text-center tabular-nums font-medium">{formatIndianGrouping(row.strike, 0)}</div>
                          <div className="flex items-center gap-2">
                            <div
                              className="h-2 rounded-r-full"
                              style={{ width: `${callW}%`, backgroundColor: "rgba(217,120,104,0.6)" }}
                            />
                            <span className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                              {(row.callOi / 100000).toFixed(1)}L
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {hoveredStrike && (
                    <div
                      className="mt-2 px-3 py-1.5 rounded text-xs tabular-nums flex flex-wrap gap-4"
                      style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                    >
                      <span>Strike ₹{formatIndianGrouping(hoveredStrike.strike, 0)}</span>
                      <span>Call Δ {hoveredStrike.callGreeks.delta} · Θ {hoveredStrike.callGreeks.theta}</span>
                      <span>Put Δ {hoveredStrike.putGreeks.delta} · Γ {hoveredStrike.putGreeks.gamma}</span>
                      <span>Vega {hoveredStrike.callGreeks.vega}</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* STAGE 6: RESOLUTION INTO WORKSPACE MODE */}
          {resolved && (
            <section
              aria-label="ATLAS Live Workspace Mode"
              data-testid="tour-resolved-workspace"
              className="py-4"
              style={{ animation: "fadeIn var(--dur-transform) var(--ease-atlas)" }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-4 mb-3">
                <div>
                  <span
                    className="text-xs uppercase tracking-widest"
                    style={{ color: "var(--accent)", fontWeight: 600 }}
                  >
                    You are now in ATLAS.
                  </span>
                  <div className="flex items-baseline gap-4 mt-1">
                    <h2 className="font-editorial text-2xl m-0">NIFTY 50 · 5-Minute Workspace</h2>
                    <span className="tabular-nums text-xl font-semibold">
                      ₹{formatIndianGrouping(intradayCandles[intradayCandles.length - 1].close)}
                    </span>
                  </div>
                </div>
                {reducedMotion && (
                  <p className="text-xs max-w-md" style={{ color: "var(--text-secondary)" }}>
                    Reduced-motion summary: resolved directly to the interactive NIFTY 50 5-minute workspace backed by real historical NSE session data.
                  </p>
                )}
              </div>

              <AtlasChart candles={intradayCandles} showVolume={false} height={360} />
            </section>
          )}
        </main>

        {/* Footer Attribution & Accessible Tour Narration */}
        <footer className="flex flex-wrap items-center justify-between gap-4 text-xs" style={{ color: "var(--text-secondary)" }}>
          <span>{tourData.attribution}</span>
          <details>
            <summary className="cursor-pointer">Accessible summary of the six tour stages</summary>
            <p className="mt-2 max-w-2xl leading-relaxed">
              Stage 0 arrives on an editorial off-white canvas. Stage 1 draws 20 real OHLC candles from the 2026-12-29 NIFTY 50 session.
              Stage 2 adds session volume bars and scroll-scrubbed crosshairs. Stage 3 reveals EMA(20), EMA(50), RSI(14), and MACD(12,26,9) across 60 sessions.
              Stage 4 adds real constituent market breadth and 11 NIFTY sectoral relative-strength tiles. Stage 5 renders a simulated Black-Scholes option chain waterfall with PCR and Max Pain.
              Stage 6 resolves into the interactive NIFTY 50 5-minute workspace with the Beacon command surface.
            </p>
          </details>
        </footer>
      </div>

      {/* Scroll Stage Anchor Elements for IntersectionObserver */}
      {!reducedMotion && (
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {STAGE_ANCHORS.map((s) => (
            <div
              key={s.id}
              id={s.id}
              style={{
                position: "absolute",
                top: `${s.range[0] * 100}%`,
                height: `${(s.range[1] - s.range[0]) * 100}%`,
                width: "1px",
              }}
            />
          ))}
        </div>
      )}

      {/* Beacon fades in upon Stage 6 resolution (or always accessible via Cmd/Ctrl-K) */}
      <Beacon
        instruments={DEFAULT_INSTRUMENTS}
        currentInstrumentId="NSE:IDX:NIFTY50"
        onIntent={handleBeaconIntent}
        visible={resolved || progress >= 0.78}
      />
    </div>
  );
}
