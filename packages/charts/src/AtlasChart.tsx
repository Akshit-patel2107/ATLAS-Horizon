"use client";

import React, { useEffect, useMemo, useRef } from "react";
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
  kind: "hline" | "trend" | "fib";
  price: number;
  label?: string;
}

export interface AtlasChartProps {
  candles: CandlePayload[];
  compareCandles?: CandlePayload[] | null;
  compareLabel?: string;
  chartType?: AtlasChartType;
  logScale?: boolean;
  percentMode?: boolean;
  ema20?: IndicatorSeries | null;
  ema50?: IndicatorSeries | null;
  bbUpper?: (number | null)[] | null;
  bbLower?: (number | null)[] | null;
  supertrend?: (number | null)[] | null;
  drawings?: ChartDrawingLine[];
  showVolume?: boolean;
  height?: number;
  onChartClickPrice?: (price: number, timestamp: string) => void;
}

// Obsidian Instrument tokens — ZERO green anywhere
const OBSIDIAN_BG = "#07080D";
const MIST_TEXT = "#9A9FAE";
const SLATE_HAIRLINE = "#252A38";
const ICE_UP = "#8FB4FF";
const CORAL_DOWN = "#E8786B";
const CHAMPAGNE = "#D8B878";
const AMBER = "#E6A447";
const PEARL = "#F2EFE8";

function toChartTime(iso: string): Time {
  return Math.floor(new Date(iso).getTime() / 1000) as Time;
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
  let lastT = 0;
  for (const c of candles) {
    let t = Math.floor(new Date(c.timestamp).getTime() / 1000);
    if (t <= lastT) t = lastT + 1;
    const diff = c.close - anchor;
    if (Math.abs(diff) >= brick) {
      const steps = Math.min(Math.floor(Math.abs(diff) / brick), 8);
      const dir = diff > 0 ? 1 : -1;
      for (let s = 0; s < steps; s++) {
        const nextAnchor = anchor + dir * brick;
        const o = anchor;
        const cl = nextAnchor;
        out.push({
          time: (t + s) as Time,
          open: o,
          high: Math.max(o, cl),
          low: Math.min(o, cl),
          close: cl,
        });
        lastT = t + s;
        anchor = nextAnchor;
      }
    }
  }
  return out.length > 0
    ? out
    : candles.map((c) => ({ time: toChartTime(c.timestamp), open: c.open, high: c.high, low: c.low, close: c.close }));
}

export function AtlasChart({
  candles,
  compareCandles = null,
  compareLabel = "Comparison",
  chartType = "candlestick",
  logScale = false,
  percentMode = false,
  ema20,
  ema50,
  bbUpper,
  bbLower,
  supertrend,
  drawings = [],
  showVolume = true,
  height = 420,
  onChartClickPrice,
}: AtlasChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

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

  useEffect(() => {
    const el = containerRef.current;
    if (!el || normalizedCandles.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { color: OBSIDIAN_BG },
        textColor: MIST_TEXT,
        fontFamily: "'Instrument Sans', system-ui, sans-serif",
      },
      grid: {
        vertLines: { color: "rgba(37, 42, 56, 0.55)" },
        horzLines: { color: "rgba(37, 42, 56, 0.55)" },
      },
      rightPriceScale: {
        borderColor: SLATE_HAIRLINE,
        mode: logScale && !percentMode ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
      timeScale: {
        borderColor: SLATE_HAIRLINE,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "rgba(216, 184, 120, 0.45)", width: 1 },
        horzLine: { color: "rgba(216, 184, 120, 0.45)", width: 1 },
      },
    });
    chartRef.current = chart;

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
      const baseVal = normalizedCandles[0].close;
      mainSeries = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: baseVal },
        topLineColor: ICE_UP,
        topFillColor1: "rgba(143, 180, 255, 0.22)",
        topFillColor2: "rgba(143, 180, 255, 0.02)",
        bottomLineColor: CORAL_DOWN,
        bottomFillColor1: "rgba(232, 120, 107, 0.02)",
        bottomFillColor2: "rgba(232, 120, 107, 0.22)",
      });
      mainSeries.setData(normalizedCandles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else if (chartType === "ohlc") {
      mainSeries = chart.addSeries(BarSeries, {
        upColor: ICE_UP,
        downColor: CORAL_DOWN,
        thinBars: false,
      });
      mainSeries.setData(
        normalizedCandles.map((c) => ({
          time: toChartTime(c.timestamp),
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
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
      const mapped =
        chartType === "heikin_ashi"
          ? toHeikinAshi(normalizedCandles)
          : chartType === "renko"
            ? toRenko(normalizedCandles)
            : normalizedCandles.map((c) => ({
                time: toChartTime(c.timestamp),
                open: c.open,
                high: c.high,
                low: c.low,
                close: c.close,
              }));
      mainSeries.setData(mapped);
    }

    // Drawings (Support, Resistance, Fibonacci retracement levels)
    if (!percentMode) {
      drawings.forEach((d) => {
        mainSeries.createPriceLine({
          price: d.price,
          color: d.kind === "fib" ? AMBER : CHAMPAGNE,
          lineWidth: 1,
          lineStyle: d.kind === "fib" ? 1 : 2,
          axisLabelVisible: true,
          title: d.label || (d.kind === "fib" ? "Fib" : "Level"),
        });
      });
    }

    // Optional % comparison overlay (normalized to start = 0%)
    if (compareCandles && compareCandles.length > 0) {
      const cmpBase = compareCandles[0].close || 1;
      const cmpSeries = chart.addSeries(LineSeries, {
        color: AMBER,
        lineWidth: 2,
        title: compareLabel,
      });
      if (percentMode) {
        cmpSeries.setData(compareCandles.map((c) => ({ time: toChartTime(c.timestamp), value: ((c.close / cmpBase) - 1) * 100 })));
      } else {
        const mainBase = normalizedCandles[0].close || 1;
        cmpSeries.setData(compareCandles.map((c) => ({ time: toChartTime(c.timestamp), value: (c.close / cmpBase) * mainBase })));
      }
    }

    const hasVol = showVolume && normalizedCandles.some((c) => c.volume > 0);
    if (hasVol && chartType !== "renko") {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        normalizedCandles.map((c) => ({
          time: toChartTime(c.timestamp),
          value: c.volume,
          color: c.close >= c.open ? "rgba(143, 180, 255, 0.25)" : "rgba(232, 120, 107, 0.25)",
        }))
      );
    }

    const addLineOverlay = (vals: (number | null)[] | undefined | null, color: string, lineWidth: 1 | 2 | 3 | 4 = 2) => {
      if (!vals || vals.length !== candles.length || percentMode) return;
      const lineData = candles
        .map((c, i) => (vals[i] !== null && vals[i] !== undefined ? { time: toChartTime(c.timestamp), value: vals[i] as number } : null))
        .filter((x): x is { time: Time; value: number } => x !== null);
      if (lineData.length === 0) return;
      const s = chart.addSeries(LineSeries, { color, lineWidth, priceLineVisible: false, lastValueVisible: false });
      s.setData(lineData);
    };

    if (ema20?.ready) addLineOverlay(ema20.values, CHAMPAGNE, 2);
    if (ema50?.ready) addLineOverlay(ema50.values, ICE_UP, 2);
    if (bbUpper) addLineOverlay(bbUpper, "rgba(154, 159, 174, 0.5)", 1);
    if (bbLower) addLineOverlay(bbLower, "rgba(154, 159, 174, 0.5)", 1);
    if (supertrend) addLineOverlay(supertrend, PEARL, 1);

    chart.timeScale().fitContent();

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
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [
    normalizedCandles,
    candles,
    compareCandles,
    compareLabel,
    chartType,
    logScale,
    percentMode,
    ema20,
    ema50,
    bbUpper,
    bbLower,
    supertrend,
    drawings,
    showVolume,
    height,
    onChartClickPrice,
  ]);

  return (
    <div
      ref={containerRef}
      data-testid="atlas-price-chart"
      style={{ width: "100%", height: `${height}px` }}
      aria-label="Interactive Obsidian financial price chart"
    />
  );
}
