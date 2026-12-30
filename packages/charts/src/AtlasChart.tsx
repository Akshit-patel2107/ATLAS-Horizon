"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  PriceScaleMode,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { CandlePayload, IndicatorSeries } from "@atlas/contracts";
import { formatINR, formatPercentChange } from "@atlas/shared";

export type AtlasChartType =
  | "candlestick"
  | "hollow"
  | "ohlc"
  | "line"
  | "area"
  | "baseline"
  | "heikin_ashi"
  | "renko";

export interface ChartDrawingLine {
  id: string;
  kind: "hline" | "trend" | "ray" | "rect" | "fib" | "measure";
  price: number;
  price2?: number;
  label?: string;
}

export interface AtlasChartProps {
  symbolLabel?: string;
  candles: CandlePayload[];
  compareCandles?: CandlePayload[] | null;
  compareLabel?: string;
  chartType?: AtlasChartType;
  logScale?: boolean;
  percentMode?: boolean;
  sma20?: IndicatorSeries | null;
  ema20?: IndicatorSeries | null;
  ema50?: IndicatorSeries | null;
  rsi14?: IndicatorSeries | null;
  macd?: IndicatorSeries | null;
  bbUpper?: (number | null)[] | null;
  bbLower?: (number | null)[] | null;
  supertrend?: (number | null)[] | null;
  drawings?: ChartDrawingLine[];
  showVolume?: boolean;
  showSubPane?: "rsi" | "macd" | "none";
  height?: number;
  onChartClickPrice?: (price: number, timestamp: string) => void;
}

const OBSIDIAN_BG = "#07080D";
const MIST_TEXT = "#9A9FAE";
const SLATE_HAIRLINE = "#252A38";
const GRID_LINE = "#151822";
const ICE_UP = "#8FB4FF";
const CORAL_DOWN = "#E8786B";
const CHAMPAGNE = "#D8B878";
const LILAC = "#B5A0E8";
const AMBER = "#E6A447";
const PEARL = "#F2EFE8";

function toChartTime(iso: string): Time {
  // Normalize daily ISO date YYYY-MM-DD cleanly so Lightweight Charts shows exact trading dates with zero holiday gaps
  return iso.slice(0, 10) as Time;
}

function toHeikinAshi(candles: CandlePayload[]) {
  const out: { time: Time; open: number; high: number; low: number; close: number }[] = [];
  let prevOpen = candles[0]?.open ?? 0;
  let prevClose = candles[0]?.close ?? 0;
  candles.forEach((c, idx) => {
    const haClose = (c.open + c.high + c.low + c.close) / 4;
    const haOpen = idx === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2;
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({ time: toChartTime(c.timestamp), open: haOpen, high: haHigh, low: haLow, close: haClose });
    prevOpen = haOpen;
    prevClose = haClose;
  });
  return out;
}

function toRenko(candles: CandlePayload[]) {
  if (candles.length < 2) return [];
  const prices = candles.map((c) => c.close);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const brick = Math.max((maxP - minP) / 14, prices[0] * 0.004, 0.5);
  let anchor = prices[0];
  const out: { time: Time; open: number; high: number; low: number; close: number }[] = [];
  let lastEpoch = 0;
  for (const c of candles) {
    let ep = Math.floor(new Date(c.timestamp).getTime() / 1000);
    if (ep <= lastEpoch) ep = lastEpoch + 1;
    const diff = c.close - anchor;
    if (Math.abs(diff) >= brick) {
      const steps = Math.min(Math.floor(Math.abs(diff) / brick), 8);
      const dir = diff > 0 ? 1 : -1;
      for (let s = 0; s < steps; s++) {
        const nextAnchor = anchor + dir * brick;
        out.push({
          time: (ep + s) as Time,
          open: anchor,
          high: Math.max(anchor, nextAnchor),
          low: Math.min(anchor, nextAnchor),
          close: nextAnchor,
        });
        lastEpoch = ep + s;
        anchor = nextAnchor;
      }
    }
  }
  return out.length > 0
    ? out
    : candles.map((c) => ({ time: toChartTime(c.timestamp), open: c.open, high: c.high, low: c.low, close: c.close }));
}

export function AtlasChart({
  symbolLabel = "INSTRUMENT",
  candles,
  compareCandles = null,
  compareLabel = "Comparison",
  chartType = "hollow",
  logScale = false,
  percentMode = false,
  sma20,
  ema20,
  ema50,
  rsi14,
  macd,
  bbUpper,
  bbLower,
  supertrend,
  drawings = [],
  showVolume = true,
  showSubPane = "rsi",
  height = 420,
  onChartClickPrice,
}: AtlasChartProps) {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const subContainerRef = useRef<HTMLDivElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const normalizedCandles = useMemo(() => {
    if (!percentMode || candles.length === 0) return candles;
    const base = candles[0].close || 1;
    return candles.map((c) => ({
      ...c,
      open: ((c.open / base) - 1) * 100,
      high: ((c.high / base) - 1) * 100,
      low: ((c.low / base) - 1) * 100,
      close: ((c.close / base) - 1) * 100,
    }));
  }, [candles, percentMode]);

  const hasSubPane = showSubPane !== "none" && ((showSubPane === "rsi" && rsi14?.ready) || (showSubPane === "macd" && macd?.ready));
  const subHeight = hasSubPane ? 124 : 0;
  const mainHeight = Math.max(220, height - subHeight);

  useEffect(() => {
    const el = mainContainerRef.current;
    const subEl = subContainerRef.current;
    if (!el || normalizedCandles.length === 0) return;

    const baseOpts = {
      layout: {
        background: { color: OBSIDIAN_BG },
        textColor: MIST_TEXT,
        fontFamily: "'Instrument Sans', system-ui, sans-serif",
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: GRID_LINE },
        horzLines: { color: GRID_LINE },
      },
      rightPriceScale: { borderColor: SLATE_HAIRLINE, minimumWidth: 74 },
      timeScale: { borderColor: SLATE_HAIRLINE, timeVisible: false, secondsVisible: false },
      crosshair: {
        vertLine: { color: "rgba(216, 184, 120, 0.55)", width: 1 as const },
        horzLine: { color: "rgba(216, 184, 120, 0.55)", width: 1 as const },
      },
    };

    const chart = createChart(el, {
      ...baseOpts,
      width: el.clientWidth,
      height: mainHeight,
      rightPriceScale: {
        borderColor: SLATE_HAIRLINE,
        minimumWidth: 74,
        mode: logScale && !percentMode ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
    });

    let mainSeries: ReturnType<IChartApi["addSeries"]>;
    if (chartType === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: CHAMPAGNE, lineWidth: 2 });
      mainSeries.setData(normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else if (chartType === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: ICE_UP,
        topColor: "rgba(143, 180, 255, 0.22)",
        bottomColor: "rgba(143, 180, 255, 0.01)",
        lineWidth: 2,
      });
      mainSeries.setData(normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else if (chartType === "baseline") {
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: normalizedCandles[0].close },
        topLineColor: ICE_UP,
        topFillColor1: "rgba(143, 180, 255, 0.22)",
        topFillColor2: "rgba(143, 180, 255, 0.02)",
        bottomLineColor: CORAL_DOWN,
        bottomFillColor1: "rgba(232, 120, 107, 0.02)",
        bottomFillColor2: "rgba(232, 120, 107, 0.22)",
      });
      mainSeries.setData(normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else if (chartType === "ohlc") {
      mainSeries = chart.addSeries(BarSeries, { upColor: ICE_UP, downColor: CORAL_DOWN, thinBars: false });
      mainSeries.setData(normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), open: c.open, high: c.high, low: c.low, close: c.close })));
    } else {
      const isHollow = chartType === "hollow" || chartType === "candlestick";
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: isHollow ? OBSIDIAN_BG : ICE_UP,
        downColor: CORAL_DOWN,
        borderUpColor: ICE_UP,
        borderDownColor: CORAL_DOWN,
        wickUpColor: ICE_UP,
        wickDownColor: CORAL_DOWN,
      });
      mainSeries.setData(
        chartType === "heikin_ashi"
          ? toHeikinAshi(normalizedCandles)
          : chartType === "renko"
            ? toRenko(normalizedCandles)
            : normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), open: c.open, high: c.high, low: c.low, close: c.close }))
      );
    }

    mainSeries.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.22 } });

    if (!percentMode) {
      drawings.forEach((d) => {
        mainSeries.createPriceLine({
          price: d.price,
          color: d.kind === "fib" ? AMBER : CHAMPAGNE,
          lineWidth: 1,
          lineStyle: d.kind === "fib" ? 1 : 2,
          axisLabelVisible: true,
          title: d.label || d.kind.toUpperCase(),
        });
      });
    }

    if (compareCandles && compareCandles.length > 0) {
      const cmpBase = compareCandles[0].close || 1;
      const cmpSeries = chart.addSeries(LineSeries, { color: AMBER, lineWidth: 2, title: compareLabel });
      if (percentMode) {
        cmpSeries.setData(compareCandles.map((c) => ({ time: toChartTime(c.timestamp), value: ((c.close / cmpBase) - 1) * 100 })));
      } else {
        const mainBase = normalizedCandles[0].close || 1;
        cmpSeries.setData(compareCandles.map((c) => ({ time: toChartTime(c.timestamp), value: (c.close / cmpBase) * mainBase })));
      }
    }

    const hasVol = showVolume && normalizedCandles.some((c) => c.volume > 0);
    if (hasVol && chartType !== "renko") {
      const volSeries = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.81, bottom: 0 } });
      volSeries.setData(
        normalizedCandles.map((c) => ({
          time: toChartTime(c.timestamp),
          value: c.volume,
          color: c.close >= c.open ? "rgba(143, 180, 255, 0.28)" : "rgba(232, 120, 107, 0.28)",
        }))
      );
    }

    const addLineOverlay = (vals: (number | null)[] | undefined | null, color: string, lineWidth: 1 | 2 = 1) => {
      if (!vals || vals.length !== candles.length || percentMode) return;
      const lineData = candles
        .map((c, i) => (vals[i] !== null && vals[i] !== undefined ? { time: toChartTime(c.timestamp), value: vals[i] as number } : null))
        .filter((x): x is { time: Time; value: number } => x !== null);
      if (lineData.length === 0) return;
      const s = chart.addSeries(LineSeries, { color, lineWidth, priceLineVisible: false, lastValueVisible: false });
      s.setData(lineData);
    };

    if (sma20?.ready) addLineOverlay(sma20.values, CHAMPAGNE, 1);
    else if (ema20?.ready) addLineOverlay(ema20.values, CHAMPAGNE, 1);
    if (ema50?.ready) addLineOverlay(ema50.values, LILAC, 1);
    if (bbUpper) addLineOverlay(bbUpper, "rgba(154, 159, 174, 0.5)", 1);
    if (bbLower) addLineOverlay(bbLower, "rgba(154, 159, 174, 0.5)", 1);
    if (supertrend) addLineOverlay(supertrend, PEARL, 1);

    let subChart: IChartApi | null = null;
    if (hasSubPane && subEl) {
      subChart = createChart(subEl, { ...baseOpts, width: subEl.clientWidth, height: subHeight });
      if (showSubPane === "rsi" && rsi14?.ready) {
        const rs = subChart.addSeries(LineSeries, { color: PEARL, lineWidth: 1, lastValueVisible: true });
        rs.setData(
          candles
            .map((c, i) => (rsi14.values[i] !== null && rsi14.values[i] !== undefined ? { time: toChartTime(c.timestamp), value: rsi14.values[i] as number } : null))
            .filter((x): x is { time: Time; value: number } => x !== null)
        );
        rs.createPriceLine({ price: 70, color: "rgba(232,120,107,0.35)", lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
        rs.createPriceLine({ price: 30, color: "rgba(143,180,255,0.35)", lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      } else if (showSubPane === "macd" && macd?.ready) {
        const ml = subChart.addSeries(LineSeries, { color: CHAMPAGNE, lineWidth: 1, lastValueVisible: true });
        ml.setData(
          candles
            .map((c, i) => (macd.values[i] !== null && macd.values[i] !== undefined ? { time: toChartTime(c.timestamp), value: macd.values[i] as number } : null))
            .filter((x): x is { time: Time; value: number } => x !== null)
        );
        const sigVals = macd.extra?.signal as (number | null)[] | undefined;
        if (sigVals) {
          const ms = subChart.addSeries(LineSeries, { color: ICE_UP, lineWidth: 1, lastValueVisible: false });
          ms.setData(
            candles
              .map((c, i) => (sigVals[i] !== null && sigVals[i] !== undefined ? { time: toChartTime(c.timestamp), value: sigVals[i] as number } : null))
              .filter((x): x is { time: Time; value: number } => x !== null)
          );
        }
      }

      // Bidirectional time scale sync across main & sub panes (atlas-terminal.html pattern)
      let busy = false;
      chart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
        if (r && !busy && subChart) {
          busy = true;
          subChart.timeScale().setVisibleLogicalRange(r);
          busy = false;
        }
      });
      subChart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
        if (r && !busy) {
          busy = true;
          chart.timeScale().setVisibleLogicalRange(r);
          busy = false;
        }
      });
      subChart.timeScale().fitContent();
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverIdx(null);
        return;
      }
      const key = String(param.time);
      const found = candles.findIndex((c) => c.timestamp.slice(0, 10) === key);
      setHoverIdx(found >= 0 ? found : null);
    });

    if (onChartClickPrice) {
      chart.subscribeClick((param) => {
        if (!param.point) return;
        const px = mainSeries.coordinateToPrice(param.point.y);
        if (px !== null && Number.isFinite(px)) {
          onChartClickPrice(Number(px.toFixed(2)), String(param.time || ""));
        }
      });
    }

    const ro = new ResizeObserver(() => {
      if (mainContainerRef.current) chart.applyOptions({ width: mainContainerRef.current.clientWidth });
      if (subChart && subContainerRef.current) subChart.applyOptions({ width: subContainerRef.current.clientWidth });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      if (subChart) subChart.remove();
    };
  }, [
    normalizedCandles,
    candles,
    compareCandles,
    compareLabel,
    chartType,
    logScale,
    percentMode,
    sma20,
    ema20,
    ema50,
    rsi14,
    macd,
    bbUpper,
    bbLower,
    supertrend,
    drawings,
    showVolume,
    showSubPane,
    hasSubPane,
    mainHeight,
    subHeight,
    onChartClickPrice,
  ]);

  const activeIdx = hoverIdx !== null && hoverIdx < candles.length ? hoverIdx : candles.length - 1;
  const bar = candles[activeIdx];
  const prevBar = activeIdx > 0 ? candles[activeIdx - 1] : null;
  const chgPct = bar && prevBar && prevBar.close > 0 ? ((bar.close / prevBar.close) - 1) * 100 : 0;

  return (
    <div className="border border-[#252A38] bg-[#07080D]">
      {/* Synced Crosshair OHLCV Legend Bar */}
      {bar && (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#252A38] px-3 py-1.5 text-[12px] tabular-nums"
          data-testid="chart-ohlc-legend"
        >
          <strong className="font-medium text-[#F2EFE8]">{symbolLabel}</strong>
          <span className="text-[#9A9FAE]">O <span className="text-[#F2EFE8]">{formatINR(bar.open)}</span></span>
          <span className="text-[#9A9FAE]">H <span className="text-[#F2EFE8]">{formatINR(bar.high)}</span></span>
          <span className="text-[#9A9FAE]">L <span className="text-[#F2EFE8]">{formatINR(bar.low)}</span></span>
          <span className="text-[#9A9FAE]">C <span className="text-[#F2EFE8]">{formatINR(bar.close)}</span></span>
          <span className={chgPct >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>
            {chgPct >= 0 ? "▲" : "▼"} {formatPercentChange(chgPct)}
          </span>
          <span className="text-[#9A9FAE]">Vol {bar.volume > 0 ? bar.volume.toLocaleString("en-IN") : "N/A (Index)"}</span>
          <span className="ml-auto font-mono text-[12px] text-[#9A9FAE]">
            {bar.timestamp.slice(0, 10)} · {chartType === "heikin_ashi" ? "Heikin-Ashi (Derived)" : "Daily EOD"}
          </span>
        </div>
      )}

      <div
        ref={mainContainerRef}
        data-testid="atlas-price-chart"
        style={{ width: "100%", height: `${mainHeight}px` }}
        aria-label="Interactive Obsidian financial price chart"
      />

      {hasSubPane && (
        <div className="border-t border-[#252A38]">
          <div className="flex items-center justify-between px-3 py-1 text-[12px] text-[#9A9FAE]">
            <span>{showSubPane === "rsi" ? "RSI (14) — Synced Oscillator Pane" : "MACD (12, 26, 9) — Synced Pane"}</span>
            <span className="text-[11px] text-[#9A9FAE]">TradingView Lightweight Charts (Apache-2.0)</span>
          </div>
          <div ref={subContainerRef} style={{ width: "100%", height: `${subHeight - 24}px` }} aria-label="Indicator sub-pane" />
        </div>
      )}
    </div>
  );
}
