"use client";

import React, { useEffect, useState } from "react";
import type { CandlePayload, IndicatorSeries, OptionChainSnapshot, QuotePayload } from "@atlas/contracts";
import { AtlasChart, type AtlasChartType, type ChartDrawingLine } from "@atlas/charts";
import {
  EmptyState,
  InstrumentButton,
  InstrumentSkeleton,
  LensSwitcher,
  MetricWithChange,
  SourceLine,
  StatusBadge,
} from "@atlas/ui";
import { formatInr, formatPercent } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore, type CompanyLens } from "@/lib/store";

const LENSES: CompanyLens[] = ["Price", "Business", "Events", "Derivatives", "Risk"];
const CHART_TYPES: { id: AtlasChartType; label: string }[] = [
  { id: "candlestick", label: "Candles" },
  { id: "hollow", label: "Hollow" },
  { id: "ohlc", label: "OHLC" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "baseline", label: "Baseline" },
  { id: "heikin_ashi", label: "Heikin-Ashi" },
  { id: "renko", label: "Renko" },
];

function SubjectPanel({
  subjectId,
  slotIndex,
  onExplain,
}: {
  subjectId: string;
  slotIndex: number;
  onExplain: (q: string) => void;
}) {
  const { lens, depth, token, compareMode, setCompareSubject } = useAtlasStore();
  const [quote, setQuote] = useState<{
    price: number;
    chgPct: number;
    chg: number;
    source: string;
    ts: string;
    dataType: string;
    freshness: string;
    payload: QuotePayload;
  } | null>(null);
  const [candles, setCandles] = useState<CandlePayload[]>([]);
  const [indicators, setIndicators] = useState<Record<string, IndicatorSeries>>({});
  const [fundRes, setFundRes] = useState<{ status: string; message: string; records?: { basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }[] } | null>(null);
  const [chain, setChain] = useState<OptionChainSnapshot | null>(null);
  const [newsItems, setNewsItems] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [metaName, setMetaName] = useState<string>("");
  const [drawings, setDrawings] = useState<ChartDrawingLine[]>([]);
  const [chartType, setChartType] = useState<AtlasChartType>("hollow");
  const [logScale, setLogScale] = useState(false);
  const [percentMode, setPercentMode] = useState(false);
  const [compareSymbol, setCompareSymbol] = useState("");
  const [compareCandles, setCompareCandles] = useState<CandlePayload[] | null>(null);
  const [drawMode, setDrawMode] = useState<"none" | "hline" | "fib">("none");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [q, c, ind, f, s] = await Promise.all([
          atlasApi.quote(subjectId),
          atlasApi.candles(subjectId, "1d", 120),
          atlasApi.indicators(subjectId, "1d", 120),
          atlasApi.fundamentals(subjectId),
          atlasApi.search(subjectId, 1).catch(() => []),
        ]);
        if (!active) return;
        const matched = s[0];
        setMetaName(matched ? `${matched.symbol} · ${matched.name}` : "");
        setQuote({
          price: q.payload.lastPrice,
          chgPct: q.payload.changePercent,
          chg: q.payload.change,
          source: q.source,
          ts: q.timestamp,
          dataType: q.dataType,
          freshness: q.freshness,
          payload: q.payload,
        });
        setCandles(c.candles);
        setIndicators(ind.indicators);
        setFundRes(f);

        if (token) {
          atlasApi.drawings(token, subjectId).then((drows) => {
            if (!active) return;
            setDrawings(
              drows.map((d) => ({
                id: d.id,
                kind: d.drawingType === "fibonacci" ? "fib" : "hline",
                price: Number(d.payload?.price || 0),
                label: String(d.payload?.label || d.drawingType),
              }))
            );
          }).catch(() => {});
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load instrument data");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [subjectId, token]);

  useEffect(() => {
    if (lens === "Derivatives") {
      atlasApi.optionChain(subjectId).then(setChain).catch(() => setChain(null));
    } else if (lens === "Events") {
      atlasApi.news(subjectId.slice(0, 8), 8).then((res) => setNewsItems(res.items || [])).catch(() => setNewsItems([]));
    }
  }, [lens, subjectId]);

  const handleLoadCompare = async () => {
    if (!compareSymbol.trim()) {
      setCompareCandles(null);
      return;
    }
    try {
      const c = await atlasApi.candles(compareSymbol.trim().toUpperCase(), "1d", 120);
      setCompareCandles(c.candles);
      setPercentMode(true);
    } catch {
      setCompareCandles(null);
    }
  };

  const handleChartClick = async (price: number) => {
    if (drawMode === "none") return;
    const newLine: ChartDrawingLine = {
      id: `local-${Date.now()}`,
      kind: drawMode,
      price,
      label: drawMode === "fib" ? `Fib ${formatInr(price)}` : `Level ${formatInr(price)}`,
    };
    setDrawings((prev) => [...prev, newLine]);
    if (token) {
      try {
        await atlasApi.saveDrawing(token, {
          instrumentId: subjectId,
          drawingType: drawMode === "fib" ? "fibonacci" : "horizontal",
          payload: { price, label: newLine.label },
        });
      } catch {
        // Keep local annotation visible in guest mode
      }
    }
    setDrawMode("none");
  };

  if (loading) return <InstrumentSkeleton lines={5} />;
  if (error) {
    return (
      <div className="rounded-[8px] border border-[#E8786B]/40 bg-[#11131B] p-4 text-xs text-[#E8786B]">
        Unable to resolve {subjectId}: {error}
      </div>
    );
  }
  if (!quote) return null;

  return (
    <div className="space-y-4 rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-medium tracking-tight text-[#F2EFE8]">
              {metaName || quote.payload.symbol || subjectId}
            </h2>
            <span className="font-mono text-xs text-[#9A9FAE]">{subjectId}</span>
            <StatusBadge status={quote.dataType} label={`${quote.dataType} · ${quote.freshness}`} />
            {compareMode && (
              <input
                value={subjectId}
                onChange={(e) => setCompareSubject(slotIndex, e.target.value)}
                aria-label={`Compare slot ${slotIndex + 1} symbol`}
                className="w-32 rounded-[4px] border border-[#252A38] bg-[#07080D] px-2 py-0.5 font-mono text-xs text-[#D8B878]"
              />
            )}
          </div>
          <SourceLine source={quote.source} asOf={quote.ts} />
        </div>

        <div className="flex items-center gap-3">
          <MetricWithChange
            label="Close"
            valueText={formatInr(quote.price)}
            changePct={quote.chgPct}
          />
          <InstrumentButton
            variant="secondary"
            onClick={() => onExplain(`Analyse ${subjectId} across technicals, volatility, and available evidence`)}
          >
            Explain
          </InstrumentButton>
        </div>
      </div>

      {lens === "Price" && (
        <div className="space-y-3">
          {depth === "pro" ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#252A38] bg-[#07080D] p-2">
              <div className="flex flex-wrap items-center gap-1">
                {CHART_TYPES.map((ct) => (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => setChartType(ct.id)}
                    className={`rounded-[4px] px-2 py-1 text-[11px] ${
                      chartType === ct.id ? "bg-[#D8B878] text-[#07080D] font-medium" : "text-[#9A9FAE] hover:text-[#F2EFE8]"
                    }`}
                  >
                    {ct.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLogScale((v) => !v)}
                  className={`rounded-[4px] border px-2 py-1 font-mono ${
                    logScale ? "border-[#D8B878] text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"
                  }`}
                >
                  LOG
                </button>
                <button
                  type="button"
                  onClick={() => setPercentMode((v) => !v)}
                  className={`rounded-[4px] border px-2 py-1 font-mono ${
                    percentMode ? "border-[#8FB4FF] text-[#8FB4FF]" : "border-[#252A38] text-[#9A9FAE]"
                  }`}
                >
                  % NORM
                </button>
                <button
                  type="button"
                  onClick={() => setDrawMode((m) => (m === "hline" ? "none" : "hline"))}
                  className={`rounded-[4px] border px-2 py-1 ${
                    drawMode === "hline" ? "border-[#D8B878] bg-[#D8B878]/15 text-[#D8B878]" : "border-[#252A38] text-[#9A9FAE]"
                  }`}
                >
                  + H-Line
                </button>
                <button
                  type="button"
                  onClick={() => setDrawMode((m) => (m === "fib" ? "none" : "fib"))}
                  className={`rounded-[4px] border px-2 py-1 ${
                    drawMode === "fib" ? "border-[#E6A447] bg-[#E6A447]/15 text-[#E6A447]" : "border-[#252A38] text-[#9A9FAE]"
                  }`}
                >
                  + Fib
                </button>
                <input
                  value={compareSymbol}
                  onChange={(e) => setCompareSymbol(e.target.value)}
                  placeholder="Compare sym (e.g. TCS)"
                  className="w-36 rounded-[4px] border border-[#252A38] bg-[#11131B] px-2 py-1 text-[11px] text-[#F2EFE8]"
                />
                <InstrumentButton variant="ghost" onClick={handleLoadCompare}>
                  Overlay
                </InstrumentButton>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-[#9A9FAE]">
              <span>Hollow Ice candles mark higher closes; solid Coral marks lower closes. Switch to Pro for 8 chart types & drawings.</span>
              <span className="font-mono text-[#D8B878]">{candles.length} daily EOD bars</span>
            </div>
          )}

          {drawMode !== "none" && (
            <div className="rounded-[4px] border border-[#D8B878]/40 bg-[#171A24] px-3 py-1.5 text-xs text-[#D8B878]">
              Click anywhere on the chart to place a persisted {drawMode === "fib" ? "Fibonacci" : "Horizontal Support/Resistance"} level.
            </div>
          )}

          <AtlasChart
            candles={candles}
            compareCandles={compareCandles}
            compareLabel={compareSymbol.toUpperCase()}
            chartType={chartType}
            logScale={logScale}
            percentMode={percentMode}
            ema20={indicators.ema20}
            ema50={indicators.ema50}
            bbUpper={indicators.bollinger?.extra?.upper as (number | null)[] | undefined}
            bbLower={indicators.bollinger?.extra?.lower as (number | null)[] | undefined}
            supertrend={indicators.supertrend?.values as (number | null)[] | undefined}
            drawings={drawings}
            height={compareMode ? 320 : 410}
            onChartClickPrice={handleChartClick}
          />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {["sma20", "ema20", "rsi14", "atr14", "adx14", "cci20", "williamsR14", "mfi14"].map((k) => {
              const s = indicators[k];
              if (!s) return null;
              return (
                <div key={k} className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-2.5 text-xs">
                  <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9A9FAE]">{s.name} ({s.period})</div>
                  {s.ready ? (
                    <div className="mt-1 font-mono text-sm text-[#F2EFE8]">
                      {typeof s.latest === "object" ? JSON.stringify(s.latest) : String(s.latest)}
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-[#E6A447]" title={s.insufficientReason || ""}>
                      Unavailable ({candles.length} bars)
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lens === "Business" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#F2EFE8]">Audited Statements & Ratios</h3>
              <p className="text-xs text-[#9A9FAE]">Standalone vs Consolidated always separated; never mixes estimates with reported filings.</p>
            </div>
            <div className="flex gap-2">
              <InstrumentButton
                variant="secondary"
                onClick={async () => {
                  const res = await atlasApi.loadSampleFundamentals();
                  setFundRes({ status: "OK", message: "Loaded sample Consolidated & Standalone fixture", records: res.records });
                }}
              >
                Load Sample Filings CSV
              </InstrumentButton>
              <label className="cursor-pointer rounded-[6px] border border-[#252A38] bg-[#171A24] px-3 py-1.5 text-xs text-[#F2EFE8] hover:border-[#D8B878]">
                Upload Financials CSV
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const res = await atlasApi.importFundamentalsCsv(f);
                    setFundRes({ status: "OK", message: `Imported ${f.name}`, records: res.records });
                  }}
                />
              </label>
            </div>
          </div>

          {fundRes?.records ? (
            <div className="grid gap-3 md:grid-cols-2">
              {fundRes.records.map((rec, i) => (
                <div key={i} className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-xs text-[#D8B878]">{rec.basis} · {rec.period}</span>
                    <StatusBadge status="HISTORICAL" label={rec.publishedDate} />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {Object.entries(rec.ratios).map(([rk, rv]) => (
                      <div key={rk} className="flex justify-between border-b border-[#252A38]/50 py-1">
                        <span className="text-[#9A9FAE]">{rk}</span>
                        <span className="font-mono text-[#F2EFE8]">{rv === null ? "Not available" : String(rv)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-[#9A9FAE]">Source: {rec.source}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title={fundRes?.status === "UNAVAILABLE" ? "Corporate fundamentals not imported for this ISIN" : "No filings loaded"}
              detail={fundRes?.message || "Exchange EOD bhavcopy does not bundle quarterly balance sheets at ₹0 cost. Import an XBRL/CSV statement or load the reference Consolidated/Standalone fixture above."}
            />
          )}
        </div>
      )}

      {lens === "Events" && (
        <div className="space-y-2">
          <p className="text-xs text-[#9A9FAE]">Real headlines parsed from Mint Markets & RBI official RSS feeds matching context keywords:</p>
          {newsItems.length === 0 ? (
            <EmptyState title="No recent RSS headlines matched" detail="Live RSS headlines only show verified matches — zero synthetic headlines are invented." />
          ) : (
            <ul className="space-y-2">
              {newsItems.map((n, i) => (
                <li key={i} className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-[#9A9FAE]">
                    <span className="text-[#D8B878]">{n.source}</span>
                    <span className="font-mono">{n.publishedAt}</span>
                  </div>
                  <a href={n.link} target="_blank" rel="noreferrer" className="mt-1 block font-medium text-[#F2EFE8] hover:text-[#D8B878]">
                    {n.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {lens === "Derivatives" && (
        <div className="space-y-3">
          {!chain || chain.strikes.length === 0 ? (
            <EmptyState
              title="No NSE F&O option chain contracts available for this security"
              detail="Only NSE F&O-enabled underlyings (NIFTY, BANKNIFTY, and ~180 F&O equities) appear in the official NSE FO Bhavcopy."
            />
          ) : (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[#D8B878]">Expiry {chain.expiry} · PCR(OI) {chain.pcrOi} · Max Pain {formatInr(chain.maxPain)}</span>
                <StatusBadge status={chain.dataType} label={chain.source} />
              </div>
              <div className="max-h-72 overflow-y-auto rounded-[6px] border border-[#252A38]">
                <table className="w-full text-right font-mono text-xs">
                  <thead className="sticky top-0 bg-[#171A24] text-[10px] uppercase text-[#9A9FAE]">
                    <tr>
                      <th className="p-2">Call OI</th>
                      <th className="p-2">Call LTP</th>
                      <th className="p-2 text-center text-[#D8B878]">Strike</th>
                      <th className="p-2">Put LTP</th>
                      <th className="p-2">Put OI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chain.strikes.slice(0, 18).map((s) => (
                      <tr key={s.strike} className="border-t border-[#252A38]/60 hover:bg-[#171A24]">
                        <td className="p-1.5 text-[#8FB4FF]">{s.callOi.toLocaleString("en-IN")}</td>
                        <td className="p-1.5">{s.callLtp.toFixed(2)}</td>
                        <td className="p-1.5 text-center font-medium text-[#D8B878]">{s.strike}</td>
                        <td className="p-1.5">{s.putLtp.toFixed(2)}</td>
                        <td className="p-1.5 text-[#E8786B]">{s.putOi.toLocaleString("en-IN")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {lens === "Risk" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3">
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">Session Range Volatility</div>
            <div className="mt-1 font-mono text-lg text-[#F2EFE8]">
              {quote.payload.high && quote.payload.low
                ? `${(((quote.payload.high - quote.payload.low) / quote.price) * 100).toFixed(2)}%`
                : "Not available"}
            </div>
            <p className="mt-1 text-[11px] text-[#9A9FAE]">Intraday high-low spread on {quote.ts.slice(0, 10)}</p>
          </div>
          <div className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3">
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">ATR(14) Volatility</div>
            <div className="mt-1 font-mono text-lg text-[#F2EFE8]">
              {indicators.atr14?.ready ? formatInr(Number(indicators.atr14.latest)) : "Needs >= 15 bars"}
            </div>
            <p className="mt-1 text-[11px] text-[#9A9FAE]">{indicators.atr14?.insufficientReason || "True range Wilder average"}</p>
          </div>
          <div className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-3">
            <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">Data Completeness</div>
            <div className="mt-1 font-mono text-lg text-[#8FB4FF]">{candles.length} Sessions</div>
            <p className="mt-1 text-[11px] text-[#9A9FAE]">EOD archive validated against zero OHLC defects</p>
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LensSwitcher lenses={LENSES.map((id) => ({ id, label: id }))} active={lens} onChange={(l) => setLens(l as CompanyLens)} />
        <div className="flex items-center gap-2">
          <InstrumentButton variant={compareMode ? "primary" : "secondary"} onClick={toggleCompareMode}>
            {compareMode ? `Split Compare (${activeSubjects.length})` : "Split Compare (Up to 3)"}
          </InstrumentButton>
        </div>
      </div>

      <div className={`grid gap-4 ${activeSubjects.length === 2 ? "lg:grid-cols-2" : activeSubjects.length === 3 ? "lg:grid-cols-3" : ""}`}>
        {activeSubjects.map((sid, idx) => (
          <SubjectPanel key={`${sid}-${idx}`} subjectId={sid} slotIndex={idx} onExplain={onExplain} />
        ))}
      </div>
    </div>
  );
}
