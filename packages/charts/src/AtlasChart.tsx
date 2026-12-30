"use client";

import React, { useEffect, useRef } from "react";
import {
  AreaSeries,
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { CandlePayload, IndicatorSeries } from "@atlas/contracts";

export interface AtlasChartProps {
  candles: CandlePayload[];
  chartType?: "candlestick" | "heikin_ashi" | "line" | "area";
  ema20?: IndicatorSeries | null;
  ema50?: IndicatorSeries | null;
  bbUpper?: (number | null)[] | null;
  bbLower?: (number | null)[] | null;
  supertrend?: (number | null)[] | null;
  supportLevel?: number | null;
  showVolume?: boolean;
  height?: number;
}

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

export function AtlasChart({
  candles,
  chartType = "candlestick",
  ema20,
  ema50,
  bbUpper,
  bbLower,
  supertrend,
  supportLevel,
  showVolume = true,
  height = 420,
}: AtlasChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { color: "#F5F8F2" },
        textColor: "#52645C",
        fontFamily: "Inter, system-ui, sans-serif",
      },
      grid: {
        vertLines: { color: "rgba(185, 217, 204, 0.35)" },
        horzLines: { color: "rgba(185, 217, 204, 0.35)" },
      },
      rightPriceScale: {
        borderColor: "#B9D9CC",
      },
      timeScale: {
        borderColor: "#B9D9CC",
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "rgba(57, 139, 120, 0.45)", width: 1 },
        horzLine: { color: "rgba(57, 139, 120, 0.45)", width: 1 },
      },
    });
    chartRef.current = chart;

    let mainSeries: ReturnType<IChartApi["addSeries"]>;
    if (chartType === "line") {
      mainSeries = chart.addSeries(LineSeries, { color: "#344B45", lineWidth: 2 });
      mainSeries.setData(candles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else if (chartType === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: "#398B78",
        topColor: "rgba(57, 139, 120, 0.22)",
        bottomColor: "rgba(57, 139, 120, 0.01)",
        lineWidth: 2,
      });
      mainSeries.setData(candles.map((c) => ({ time: toChartTime(c.timestamp), value: c.close })));
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#398B78",
        downColor: "#D97868",
        borderUpColor: "#398B78",
        borderDownColor: "#D97868",
        wickUpColor: "#398B78",
        wickDownColor: "#D97868",
      });
      const mapped =
        chartType === "heikin_ashi"
          ? toHeikinAshi(candles)
          : candles.map((c) => ({
              time: toChartTime(c.timestamp),
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
            }));
      mainSeries.setData(mapped);
    }

    if (supportLevel && Number.isFinite(supportLevel)) {
      mainSeries.createPriceLine({
        price: supportLevel,
        color: "#E9B94D",
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "Level",
      });
    }

    const hasVol = showVolume && candles.some((c) => c.volume > 0);
    if (hasVol) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        candles.map((c) => ({
          time: toChartTime(c.timestamp),
          value: c.volume,
          color: c.close >= c.open ? "rgba(57, 139, 120, 0.28)" : "rgba(217, 120, 104, 0.28)",
        }))
      );
    }

    const addLineOverlay = (vals: (number | null)[] | undefined | null, color: string, lineWidth: 1 | 2 | 3 | 4 = 2) => {
      if (!vals || vals.length !== candles.length) return;
      const lineData = candles
        .map((c, i) => (vals[i] !== null && vals[i] !== undefined ? { time: toChartTime(c.timestamp), value: vals[i] as number } : null))
        .filter((x): x is { time: Time; value: number } => x !== null);
      if (lineData.length === 0) return;
      const s = chart.addSeries(LineSeries, { color, lineWidth, priceLineVisible: false, lastValueVisible: false });
      s.setData(lineData);
    };

    if (ema20?.ready) addLineOverlay(ema20.values, "#398B78", 2);
    if (ema50?.ready) addLineOverlay(ema50.values, "#E9B94D", 2);
    if (bbUpper) addLineOverlay(bbUpper, "rgba(82, 100, 92, 0.5)", 1);
    if (bbLower) addLineOverlay(bbLower, "rgba(82, 100, 92, 0.5)", 1);
    if (supertrend) addLineOverlay(supertrend, "#344B45", 1);

    chart.timeScale().fitContent();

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
  }, [candles, chartType, ema20, ema50, bbUpper, bbLower, supertrend, supportLevel, showVolume, height]);

  return (
    <div
      ref={containerRef}
      data-testid="atlas-price-chart"
      style={{ width: "100%", height: `${height}px` }}
      aria-label="Interactive financial price chart"
    />
  );
}
