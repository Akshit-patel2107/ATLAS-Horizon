"use client";

import React, { useEffect, useState } from "react";
import type { CandlePayload, IndicatorSeries, OptionChainSnapshot, QuotePayload } from "@atlas/contracts";
import { AtlasChart, type AtlasChartType, type ChartDrawingLine } from "@atlas/charts";
import { EmptyState, InstrumentButton, InstrumentSkeleton, LensSwitcher, StatusBadge } from "@atlas/ui";
import { formatINR, formatPercentChange } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore, type CompanyLens } from "@/lib/store";

const LENSES: CompanyLens[] = ["Price", "Business", "Events", "Derivatives", "Risk"];
const CHART_TYPES: { id: AtlasChartType; label: string }[] = [
  { id: "hollow", label: "Hollow" },
  { id: "candlestick", label: "Candles" },
  { id: "ohlc", label: "OHLC" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "baseline", label: "Baseline" },
  { id: "heikin_ashi", label: "Heikin-Ashi" },
];
const TIMEFRAMES = [
  { id: "1m", enabled: false, reason: "Requires Groww live/intraday API subscription in Personal Mode" },
  { id: "5m", enabled: false, reason: "Requires Groww live/intraday API subscription in Personal Mode" },
  { id: "15m", enabled: false, reason: "Requires Groww live/intraday API subscription in Personal Mode" },
  { id: "1h", enabled: false, reason: "Requires Groww live/intraday API subscription in Personal Mode" },
  { id: "1D", enabled: true, reason: "Official NSE EOD Bhavcopy" },
  { id: "1W", enabled: true, reason: "Derived weekly bars from NSE EOD Bhavcopy" },
  { id: "1M", enabled: true, reason: "Derived monthly bars from NSE EOD Bhavcopy" },
] as const;

function aggregatePeriod(candles: CandlePayload[], tf: "1D" | "1W" | "1M"): CandlePayload[] {
  if (tf === "1D" || candles.length === 0) return candles;
  const groups = new Map<string, CandlePayload[]>();
  for (const c of candles) {
    const dt = new Date(c.timestamp);
    let key = c.timestamp.slice(0, 7);
    if (tf === "1W") {
      const jan1 = new Date(dt.getFullYear(), 0, 1);
      const wk = Math.ceil(((dt.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
      key = `${dt.getFullYear()}-W${String(wk).padStart(2, "0")}`;
    }
    const arr = groups.get(key) || [];
    arr.push(c);
    groups.set(key, arr);
  }
  return Array.from(groups.values()).map((grp) => ({
    timestamp: grp[grp.length - 1].timestamp,
    timestampIst: grp[grp.length - 1].timestampIst,
    open: grp[0].open,
    high: Math.max(...grp.map((x) => x.high)),
    low: Math.min(...grp.map((x) => x.low)),
    close: grp[grp.length - 1].close,
    volume: grp.reduce((s, x) => s + x.volume, 0),
  }));
}

function SubjectPanel({
  subjectId,
  slotIndex,
  onExplain,
}: {
  subjectId: string;
  slotIndex: number;
  onExplain: (q: string) => void;
}) {
  const { lens, depth, token, compareMode, setCompareSubject, publicMode } = useAtlasStore();
  const [quote, setQuote] = useState<{ price: number; chgPct: number; source: string; ts: string; dataType: string; freshness: string; payload: QuotePayload } | null>(null);
  const [metaName, setMetaName] = useState<string>("");
  const [candles, setCandles] = useState<CandlePayload[]>([]);
  const [indicators, setIndicators] = useState<Record<string, IndicatorSeries>>({});
  const [fundRes, setFundRes] = useState<{ status: string; message: string; records?: { basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }[] } | null>(null);
  const [chain, setChain] = useState<OptionChainSnapshot | null>(null);
  const [newsItems, setNewsItems] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [drawings, setDrawings] = useState<ChartDrawingLine[]>([]);
  const [chartType, setChartType] = useState<AtlasChartType>("hollow");
  const [tf, setTf] = useState<"1D" | "1W" | "1M">("1D");
  const [subPane, setSubPane] = useState<"rsi" | "macd" | "none">("rsi");
  const [adjusted, setAdjusted] = useState(true);
  const [logScale, setLogScale] = useState(false);
  const [percentMode, setPercentMode] = useState(false);
  const [compareSymbol, setCompareSymbol] = useState("");
  const [compareCandles, setCompareCandles] = useState<CandlePayload[] | null>(null);
  const [drawMode, setDrawMode] = useState<"none" | "hline" | "trend" | "ray" | "rect" | "fib" | "measure">("none");
  const [filingDiff, setFilingDiff] = useState<{ summary: { addedCount: number; removedCount: number; changedCount: number }; changed: { metric: string; previous: string; current: string; pctChange: number | null }[]; added: { metric: string; value: string }[] } | null>(null);
  const [prevFText, setPrevFText] = useState("Revenue Cr: 231000 | p.14\nEBITDA Cr: 38200 | p.14\nNet Debt/Equity: 0.42 | p.18");
  const [currFText, setCurrFText] = useState("Revenue Cr: 244500 | p.15\nEBITDA Cr: 41100 | p.15\nNet Debt/Equity: 0.39 | p.19\nNew Energy Capex Cr: 12400 | p.21");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (publicMode) {
      setLoading(false);
      setError("Exchange prices locked in PUBLIC mode. Switch to PERSONAL mode in header or import your own CSV filings under Business.");
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      atlasApi.quote(subjectId),
      atlasApi.candles(subjectId, "1d", 250),
      atlasApi.indicators(subjectId, "1d", 250),
      atlasApi.fundamentals(subjectId),
      atlasApi.search(subjectId, 1).catch(() => []),
    ])
      .then(([q, c, ind, f, s]) => {
        if (!active) return;
        const m = s[0];
        setMetaName(m ? `${m.symbol} · ${m.name}` : "");
        setQuote({ price: q.payload.lastPrice, chgPct: q.payload.changePercent, source: q.source, ts: q.timestamp, dataType: q.dataType, freshness: q.freshness, payload: q.payload });
        setCandles(c.candles);
        setIndicators(ind.indicators);
        setFundRes(f);
        if (token) {
          atlasApi.drawings(token, subjectId).then((drows) => {
            if (active) setDrawings(drows.map((d) => ({ id: d.id, kind: (d.drawingType === "fibonacci" ? "fib" : "hline") as ChartDrawingLine["kind"], price: Number(d.payload?.price || 0), label: String(d.payload?.label || d.drawingType) })));
          }).catch(() => {});
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load instrument data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [subjectId, token, publicMode, adjusted]);

  useEffect(() => {
    if (lens === "Derivatives" && !publicMode) {
      atlasApi.optionChain(subjectId).then(setChain).catch(() => setChain(null));
    } else if (lens === "Events") {
      atlasApi.news(metaName.split(" ")[0] || "", 10).then((res) => setNewsItems(res.items || [])).catch(() => setNewsItems([]));
    }
  }, [lens, subjectId, metaName, publicMode]);

  const handleChartClick = async (price: number) => {
    if (drawMode === "none") return;
    const newLine: ChartDrawingLine = { id: `d-${Date.now()}`, kind: drawMode, price, label: `${drawMode.toUpperCase()} ${formatINR(price)}` };
    setDrawings((prev) => [...prev, newLine]);
    if (token) {
      await atlasApi.saveDrawing(token, { instrumentId: subjectId, drawingType: drawMode === "fib" ? "fibonacci" : drawMode === "trend" ? "trendline" : "horizontal", payload: { price, label: newLine.label } }).catch(() => {});
    }
    setDrawMode("none");
  };

  if (loading) return <InstrumentSkeleton lines={6} />;
  if (error && lens === "Price") {
    return (
      <EmptyState
        title="Market Data Locked / Unavailable"
        detail={error}
        action={<InstrumentButton onClick={() => onExplain(`Explain ${subjectId} conceptual framework`)}>Ask ATLAS</InstrumentButton>}
      />
    );
  }

  const displayedCandles = aggregatePeriod(candles, tf);

  return (
    <div className="space-y-3 border border-[#252A38] bg-[#11131B] p-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252A38] pb-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-medium text-[#F2EFE8]">{metaName || subjectId}</h2>
            <span className="font-mono text-[12px] text-[#9A9FAE]">{subjectId}</span>
            {quote && <StatusBadge status={quote.dataType} label={`${quote.dataType} · ${adjusted ? "Adjusted" : "Unadjusted"}`} source={quote.source} asOf={quote.ts} />}
            {compareMode && (
              <input value={subjectId} onChange={(e) => setCompareSubject(slotIndex, e.target.value)} className="w-28 rounded-[3px] border border-[#252A38] bg-[#07080D] px-2 py-0.5 font-mono text-[12px] text-[#D8B878]" />
            )}
          </div>
          {quote && <p className="text-[12px] text-[#9A9FAE]">Source: {quote.source} · As of {quote.ts.slice(0, 10)}</p>}
        </div>

        <div className="flex items-center gap-3">
          {quote && (
            <div className="text-right tabular-nums">
              <div className="text-base font-medium text-[#F2EFE8]">{formatINR(quote.price)}</div>
              <div className={`text-[12px] ${quote.chgPct >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
                {quote.chgPct >= 0 ? "▲" : "▼"} {formatPercentChange(quote.chgPct)}
              </div>
            </div>
          )}
          <InstrumentButton variant="primary" size="sm" onClick={() => onExplain(`Analyse ${subjectId} price action, breadth correlation, indicators, and risk factors`)}>
            Analyse
          </InstrumentButton>
        </div>
      </div>

      {lens === "Price" && (
        <div className="space-y-2">
          {/* Toolbar Row: Timeframes + Chart Types + Drawings + Compare */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252A38] pb-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-1">
              {TIMEFRAMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.enabled}
                  title={item.reason}
                  onClick={() => { if (item.enabled && (item.id === "1D" || item.id === "1W" || item.id === "1M")) setTf(item.id); }}
                  className={`rounded-[3px] px-2 py-0.5 font-mono ${
                    !item.enabled ? "opacity-35 cursor-not-allowed text-[#9A9FAE]" : tf === item.id ? "bg-[#171A24] text-[#D8B878] border border-[#D8B878]/50" : "text-[#9A9FAE] hover:text-[#F2EFE8]"
                  }`}
                >
                  {item.id}
                </button>
              ))}
              <span className="mx-1 text-[#252A38]">|</span>
              {CHART_TYPES.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => setChartType(ct.id)}
                  className={`rounded-[3px] px-2 py-0.5 ${chartType === ct.id ? "bg-[#D8B878] text-[#07080D] font-medium" : "text-[#9A9FAE] hover:text-[#F2EFE8]"}`}
                >
                  {ct.label}
                </button>
              ))}
            </div>

            {depth === "pro" && (
              <div className="flex flex-wrap items-center gap-1">
                {(["hline", "trend", "ray", "rect", "fib", "measure"] as const).map((tool) => (
                  <button
                    key={tool}
                    type="button"
                    onClick={() => setDrawMode((m) => (m === tool ? "none" : tool))}
                    className={`rounded-[3px] border px-1.5 py-0.5 uppercase ${drawMode === tool ? "border-[#D8B878] text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"}`}
                  >
                    {tool}
                  </button>
                ))}
                <button type="button" onClick={() => setDrawings((d) => d.slice(0, -1))} className="rounded-[3px] border border-[#252A38] px-1.5 py-0.5 text-[#9A9FAE]">Undo</button>
                <button type="button" onClick={() => setSubPane((p) => (p === "rsi" ? "macd" : p === "macd" ? "none" : "rsi"))} className="rounded-[3px] border border-[#252A38] px-1.5 py-0.5 text-[#D8B878]">
                  Pane: {subPane.toUpperCase()}
                </button>
                <button type="button" onClick={() => setLogScale((v) => !v)} className={`rounded-[3px] border px-1.5 py-0.5 ${logScale ? "border-[#D8B878] text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"}`}>LOG</button>
                <button type="button" onClick={() => setAdjusted((v) => !v)} className="rounded-[3px] border border-[#252A38] px-1.5 py-0.5 text-[#9A9FAE]">{adjusted ? "ADJ" : "RAW"}</button>
                <input
                  value={compareSymbol}
                  onChange={(e) => setCompareSymbol(e.target.value)}
                  placeholder="Compare sym"
                  className="w-24 rounded-[3px] border border-[#252A38] bg-[#07080D] px-1.5 py-0.5 text-[12px] text-[#F2EFE8]"
                />
                <InstrumentButton
                  size="sm"
                  onClick={async () => {
                    if (!compareSymbol.trim()) { setCompareCandles(null); setPercentMode(false); return; }
                    const res = await atlasApi.candles(compareSymbol.trim().toUpperCase(), "1d", 250);
                    setCompareCandles(res.candles);
                    setPercentMode(true);
                  }}
                >
                  % Cmp
                </InstrumentButton>
              </div>
            )}
          </div>

          <AtlasChart
            symbolLabel={metaName.split(" ")[0] || subjectId}
            candles={displayedCandles}
            compareCandles={compareCandles}
            compareLabel={compareSymbol.toUpperCase()}
            chartType={chartType}
            logScale={logScale}
            percentMode={percentMode}
            sma20={tf === "1D" ? indicators.sma20 : null}
            ema20={tf === "1D" ? indicators.ema20 : null}
            ema50={tf === "1D" ? indicators.ema50 : null}
            rsi14={tf === "1D" ? indicators.rsi14 : null}
            macd={tf === "1D" ? indicators.macd : null}
            bbUpper={tf === "1D" ? (indicators.bollinger?.extra?.upper as (number | null)[] | undefined) : null}
            bbLower={tf === "1D" ? (indicators.bollinger?.extra?.lower as (number | null)[] | undefined) : null}
            supertrend={tf === "1D" ? (indicators.supertrend?.values as (number | null)[] | undefined) : null}
            drawings={drawings}
            showSubPane={tf === "1D" ? subPane : "none"}
            height={compareMode ? 360 : 470}
            onChartClickPrice={handleChartClick}
          />

          {/* Compact Computed Indicator Table */}
          <div className="grid grid-cols-2 gap-px border border-[#252A38] bg-[#252A38] sm:grid-cols-4 lg:grid-cols-8">
            {["sma20", "ema20", "ema50", "rsi14", "atr14", "adx14", "cci20", "williamsR14"].map((k) => {
              const s = indicators[k];
              if (!s) return null;
              return (
                <div key={k} className="bg-[#07080D] p-2 text-[12px]">
                  <div className="text-[#9A9FAE]">{s.name}({s.period})</div>
                  <div className="mt-0.5 font-mono text-[13px] text-[#F2EFE8]">
                    {s.ready ? (typeof s.latest === "object" ? Object.values(s.latest || {})[0] : String(s.latest)) : `Need >=${k.slice(-2)} bars`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lens === "Business" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252A38] pb-2">
            <div>
              <h3 className="text-sm font-medium text-[#F2EFE8]">Financial Statements & Filing Changes</h3>
              <p className="text-[12px] text-[#9A9FAE]">Standalone & Consolidated always separated; Filing Changes computed in Python code.</p>
            </div>
            <div className="flex gap-2">
              <InstrumentButton
                size="sm"
                onClick={async () => {
                  const res = await atlasApi.loadSampleFundamentals();
                  setFundRes({ status: "OK", message: "Loaded sample filings fixture", records: res.records });
                }}
              >
                Load Sample Filings
              </InstrumentButton>
              <label className="cursor-pointer rounded-[3px] border border-[#252A38] bg-[#07080D] px-2.5 py-1 text-[12px] text-[#F2EFE8] hover:border-[#D8B878]">
                Upload Filings CSV
                <input type="file" accept=".csv" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const res = await atlasApi.importFundamentalsCsv(f);
                  setFundRes({ status: "OK", message: `Imported ${f.name}`, records: res.records });
                }} />
              </label>
            </div>
          </div>

          {fundRes?.records ? (
            <div className="grid gap-3 md:grid-cols-2">
              {fundRes.records.map((rec, i) => (
                <div key={i} className="border border-[#252A38] bg-[#07080D] p-3 text-[13px]">
                  <div className="mb-2 flex items-center justify-between border-b border-[#252A38] pb-1">
                    <span className="font-mono text-[#D8B878]">{rec.basis} · {rec.period}</span>
                    <StatusBadge status="historical" label={rec.publishedDate} />
                  </div>
                  <table className="w-full">
                    <tbody>
                      {Object.entries(rec.ratios).map(([rk, rv]) => (
                        <tr key={rk} className="h-[30px] border-b border-[#252A38]/50">
                          <td className="text-[#9A9FAE]">{rk}</td>
                          <td className="text-right font-mono text-[#F2EFE8]">{rv === null ? "Not available" : String(rv)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Corporate Filings Not Imported for This ISIN"
              detail={fundRes?.message || "Import quarterly/annual CSV filings or load the Consolidated/Standalone fixture above."}
            />
          )}

          {/* Code-Computed Filing Changes Comparator */}
          <div className="border border-[#252A38] bg-[#07080D] p-3 space-y-2 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#D8B878]">Filing Changes Comparator (Zero LLM Math)</span>
              <InstrumentButton
                size="sm"
                variant="primary"
                onClick={async () => setFilingDiff(await atlasApi.diffFilings({ previousText: prevFText, currentText: currFText, previousLabel: "Q2 FY26", currentLabel: "Q3 FY26" }))}
              >
                Compare Filings
              </InstrumentButton>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <textarea value={prevFText} onChange={(e) => setPrevFText(e.target.value)} rows={3} className="rounded-[3px] border border-[#252A38] bg-[#11131B] p-2 font-mono text-[12px] text-[#F2EFE8]" />
              <textarea value={currFText} onChange={(e) => setCurrFText(e.target.value)} rows={3} className="rounded-[3px] border border-[#252A38] bg-[#11131B] p-2 font-mono text-[12px] text-[#F2EFE8]" />
            </div>
            {filingDiff && (
              <div className="border-t border-[#252A38] pt-2 font-mono text-[12px] space-y-1">
                <div className="text-[#9A9FAE]">Added: {filingDiff.summary.addedCount} · Removed: {filingDiff.summary.removedCount} · Changed: {filingDiff.summary.changedCount}</div>
                {filingDiff.changed.map((c, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{c.metric}: {c.previous} → {c.current}</span>
                    <span className={c.pctChange && c.pctChange >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>{c.pctChange !== null ? `${c.pctChange > 0 ? "+" : ""}${c.pctChange}%` : "Modified"}</span>
                  </div>
                ))}
                {filingDiff.added.map((a, i) => (
                  <div key={i} className="text-[#D8B878]">+ Added: {a.metric} = {a.value}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {lens === "Events" && (
        <div className="space-y-2 text-[13px]">
          <p className="text-[12px] text-[#9A9FAE]">What Changed Timeline — corporate events & permitted RSS items (&ldquo;coincided around the same date&rdquo;, never asserted as cause):</p>
          {newsItems.length === 0 ? (
            <EmptyState title="No Recent Matched Events" detail="No matching headlines or exchange disclosures in current RSS buffer." />
          ) : (
            <table className="w-full border border-[#252A38]">
              <tbody>
                {newsItems.map((n, i) => (
                  <tr key={i} className="h-[34px] border-b border-[#252A38] bg-[#07080D]">
                    <td className="px-3 font-mono text-[12px] text-[#9A9FAE]">{n.publishedAt.slice(0, 16)}</td>
                    <td className="px-2 text-[12px] text-[#D8B878]">{n.source}</td>
                    <td className="px-3"><a href={n.link} target="_blank" rel="noreferrer" className="text-[#F2EFE8] hover:text-[#D8B878]">{n.title}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {lens === "Derivatives" && chain && (
        <div className="max-h-72 overflow-y-auto border border-[#252A38]">
          <table className="w-full text-right font-mono text-[13px]">
            <thead className="sticky top-0 bg-[#171A24] text-[12px] text-[#9A9FAE]">
              <tr className="h-[32px]">
                <th className="px-2">Call OI</th>
                <th className="px-2">Call LTP</th>
                <th className="px-2 text-center text-[#D8B878]">Strike</th>
                <th className="px-2">Put LTP</th>
                <th className="px-2">Put OI</th>
              </tr>
            </thead>
            <tbody>
              {chain.strikes.map((s) => (
                <tr key={s.strike} className="h-[30px] border-t border-[#252A38] hover:bg-[#171A24]">
                  <td className="px-2 text-[#8FB4FF]">{s.callOi.toLocaleString("en-IN")}</td>
                  <td className="px-2">{s.callLtp.toFixed(2)}</td>
                  <td className="px-2 text-center font-medium text-[#D8B878]">{s.strike}</td>
                  <td className="px-2">{s.putLtp.toFixed(2)}</td>
                  <td className="px-2 text-[#E8786B]">{s.putOi.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {lens === "Risk" && quote && (
        <div className="grid gap-px border border-[#252A38] bg-[#252A38] sm:grid-cols-3 text-[13px]">
          <div className="bg-[#07080D] p-3">
            <div className="text-[#9A9FAE]">ATR(14) Volatility</div>
            <div className="mt-1 font-mono text-base text-[#F2EFE8]">{indicators.atr14?.ready ? formatINR(Number(indicators.atr14.latest)) : "Needs >=15 bars"}</div>
          </div>
          <div className="bg-[#07080D] p-3">
            <div className="text-[#9A9FAE]">Session High–Low Spread</div>
            <div className="mt-1 font-mono text-base text-[#F2EFE8]">{(((quote.payload.high - quote.payload.low) / quote.price) * 100).toFixed(2)}%</div>
          </div>
          <div className="bg-[#07080D] p-3">
            <div className="text-[#9A9FAE]">History Depth</div>
            <div className="mt-1 font-mono text-base text-[#8FB4FF]">{candles.length} Sessions</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CompanyWorkspace({ onExplain }: { onExplain: (q: string) => void }) {
  const { subjects, lens, setLens, compareMode, toggleCompareMode } = useAtlasStore();
  const activeSubjects = compareMode ? subjects.slice(0, 3) : [subjects[0] || "INE002A01018"];

  return (
    <div className="space-y-3" data-testid="stage-company">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LensSwitcher lenses={LENSES.map((id) => ({ id, label: id }))} active={lens} onChange={(l) => setLens(l as CompanyLens)} />
        <InstrumentButton size="sm" variant={compareMode ? "primary" : "secondary"} onClick={toggleCompareMode}>
          {compareMode ? `Split Compare (${activeSubjects.length}/3)` : "Split Compare"}
        </InstrumentButton>
      </div>

      <div className={`grid gap-3 ${activeSubjects.length === 2 ? "lg:grid-cols-2" : activeSubjects.length === 3 ? "lg:grid-cols-3" : ""}`}>
        {activeSubjects.map((sid, idx) => (
          <SubjectPanel key={`${sid}-${idx}`} subjectId={sid} slotIndex={idx} onExplain={onExplain} />
        ))}
      </div>
    </div>
  );
}
