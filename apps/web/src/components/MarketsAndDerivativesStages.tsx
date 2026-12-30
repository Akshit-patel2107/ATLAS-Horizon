"use client";

import React, { useEffect, useState } from "react";
import type { MarketIntelligenceSnapshot, OptionChainSnapshot, RadarHit } from "@atlas/contracts";
import { AtlasChart, AtlasEChart } from "@atlas/charts";
import {
  EmptyState,
  InstrumentButton,
  InstrumentSkeleton,
  MetricWithChange,
  SourceLine,
  StatusBadge,
} from "@atlas/ui";
import { directionGlyph, formatInr, formatPercent } from "@atlas/shared";
import { atlasApi, type UniverseEquityRow } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

export function TodayStage({ onExplain }: { onExplain: (q: string) => void }) {
  const { setStage, publicMode } = useAtlasStore();
  const [intel, setIntel] = useState<MarketIntelligenceSnapshot | null>(null);
  const [news, setNews] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr(null);
    Promise.all([atlasApi.marketIntelligence(), atlasApi.news("", 6)])
      .then(([mi, nw]) => {
        if (!active) return;
        setIntel(mi);
        setNews(nw.items || []);
      })
      .catch((e) => {
        if (active) setErr(e instanceof Error ? e.message : "Unavailable in Public Mode");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [publicMode]);

  if (loading) return <InstrumentSkeleton lines={6} />;
  if (err || !intel) {
    return (
      <EmptyState
        title={publicMode ? "Public Mode Active — Exchange Feed Locked" : "Market Snapshot Unavailable"}
        detail={
          err ||
          "Exchange daily closes are withheld in Public Mode unless a commercial vendor license is configured. Switch to Personal Mode in the top bar to view your local NSE/BSE archive."
        }
      />
    );
  }

  const nifty = intel.indices.find((i) => (i.payload.name || i.instrumentId).toUpperCase().includes("NIFTY 50"));

  return (
    <div className="space-y-6" data-testid="stage-today">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#252A38] pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#D8B878]">
            Market Today · Regime {intel.regime?.classification || "OBSERVED"}
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-[#F2EFE8]">
            Indian Equities & Sector Rotation
          </h1>
          <SourceLine source={intel.source} asOf={intel.asOfIst} />
        </div>
        <div className="flex items-center gap-4">
          {nifty && (
            <MetricWithChange
              label="NIFTY 50"
              valueText={nifty.payload.lastPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              changePct={nifty.payload.changePercent}
            />
          )}
          <InstrumentButton variant="secondary" onClick={() => onExplain("Summarise NIFTY market regime, breadth, and sector relative strength")}>
            Explain Regime
          </InstrumentButton>
        </div>
      </div>

      {/* Regime + Breadth + VIX + Top10 Concentration */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">Breadth (A / D / U)</div>
          <div className="mt-1 font-mono text-lg text-[#F2EFE8]">
            <span className="text-[#8FB4FF]">▲ {intel.breadth.advances}</span> /{" "}
            <span className="text-[#E8786B]">▼ {intel.breadth.declines}</span> / {intel.breadth.unchanged}
          </div>
          <div className="mt-1 font-mono text-xs text-[#9A9FAE]">
            A/D Ratio: {intel.breadth.adRatio ?? "—"} · Universe {intel.breadth.universeSize}
          </div>
        </div>

        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">India VIX</div>
          <div className="mt-1 font-mono text-lg text-[#F2EFE8]">
            {intel.volatility.indiaVix !== null && intel.volatility.indiaVix !== undefined ? intel.volatility.indiaVix.toFixed(2) : "Not available"}
          </div>
          <div className="mt-1 text-xs leading-snug text-[#9A9FAE]">NSE India VIX EOD close · ind_close_all</div>
        </div>

        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">Top-10 Turnover Share</div>
          <div className="mt-1 font-mono text-lg text-[#D8B878]">
            {intel.concentration.top10TurnoverSharePct ?? intel.concentration.top10WeightEstimatePct ?? "—"}%
          </div>
          <div className="mt-1 text-xs leading-snug text-[#9A9FAE]">Share of NSE cash traded value</div>
        </div>

        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="text-[11px] uppercase tracking-[0.08em] text-[#9A9FAE]">Detected Regime</div>
          <div className="mt-1 font-mono text-lg text-[#8FB4FF]">{intel.regime?.classification || "OBSERVED"}</div>
          <div className="mt-1 text-xs text-[#9A9FAE]">{intel.regime?.factors?.[0] || "Quantitative rule-based"}</div>
        </div>
      </div>

      {/* Indices strip & 11 Sector Relative Strength bars */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-[#F2EFE8]">Benchmark & Broad Indices</h2>
            <StatusBadge status="EOD" label="NSE Indices" />
          </div>
          <div className="divide-y divide-[#252A38]/60">
            {intel.indices.slice(0, 10).map((idx) => (
              <div key={idx.instrumentId} className="flex items-center justify-between py-2 text-xs">
                <span className="font-medium text-[#F2EFE8]">{idx.payload.name || idx.instrumentId}</span>
                <div className="flex items-center gap-4 font-mono">
                  <span>{idx.payload.lastPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
                  <span className={idx.payload.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>
                    {directionGlyph(idx.payload.changePercent)} {formatPercent(idx.payload.changePercent)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-[#F2EFE8]">NIFTY Sectoral Relative Strength</h2>
            <InstrumentButton variant="ghost" onClick={() => setStage("universe", undefined, "Universe")}>
              Open Universe →
            </InstrumentButton>
          </div>
          <div className="space-y-2">
            {intel.sectors.map((sec) => {
              const up = sec.changePercent >= 0;
              return (
                <div key={sec.name} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#F2EFE8]">{sec.name}</span>
                    <span className={`font-mono ${up ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
                      {directionGlyph(sec.changePercent)} {formatPercent(sec.changePercent)} (RS {sec.relativeStrength >= 0 ? "+" : ""}
                      {sec.relativeStrength.toFixed(2)})
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#07080D]">
                    <div
                      className={up ? "h-full bg-[#8FB4FF]" : "h-full bg-[#E8786B]"}
                      style={{ width: `${Math.min(100, Math.max(8, Math.abs(sec.changePercent) * 28))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {news.length > 0 && (
        <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium text-[#F2EFE8]">RBI & Market RSS Wire</h2>
            <span className="font-mono text-[11px] text-[#9A9FAE]">Live Public RSS · Chronological</span>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {news.map((n, i) => (
              <a
                key={i}
                href={n.link}
                target="_blank"
                rel="noreferrer"
                className="rounded-[6px] border border-[#252A38] bg-[#07080D] p-2.5 text-xs hover:border-[#D8B878]"
              >
                <div className="flex justify-between text-[10px] text-[#9A9FAE]">
                  <span className="text-[#D8B878]">{n.source}</span>
                  <span className="font-mono">{n.publishedAt}</span>
                </div>
                <div className="mt-1 font-medium text-[#F2EFE8]">{n.title}</div>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function UniverseStage() {
  const { setStage, publicMode } = useAtlasStore();
  const [segment, setSegment] = useState("");
  const [filterQ, setFilterQ] = useState("");
  const [viewMode, setViewMode] = useState<"map" | "table">("map");
  const [data, setData] = useState<{ tradeDate: string | null; count: number; items: UniverseEquityRow[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    atlasApi
      .universe(segment, 120)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [segment, publicMode]);

  const rows = (data?.items || []).filter(
    (r) =>
      !filterQ.trim() ||
      r.symbol.toLowerCase().includes(filterQ.toLowerCase()) ||
      r.name.toLowerCase().includes(filterQ.toLowerCase()) ||
      r.isin.toLowerCase().includes(filterQ.toLowerCase())
  );

  // Sector aggregation for zoomable / hierarchical map
  const sectors = Array.from(
    rows.reduce((acc, r) => {
      const s = acc.get(r.sector) || { turnover: 0, count: 0, avgChg: 0 };
      s.turnover += r.turnoverCr;
      s.avgChg = (s.avgChg * s.count + r.changePercent) / (s.count + 1);
      s.count += 1;
      acc.set(r.sector, s);
      return acc;
    }, new Map<string, { turnover: number; count: number; avgChg: number }>())
  );

  return (
    <div className="space-y-4" data-testid="stage-universe">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Liquid NSE/BSE Universe</h1>
          <p className="text-xs text-[#9A9FAE]">
            ISIN-unified instruments · Session {data?.tradeDate || "Latest"} · Click any security to focus Company Lens
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={filterQ}
            onChange={(e) => setFilterQ(e.target.value)}
            placeholder="Filter symbol, name, ISIN..."
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-3 py-1.5 text-xs text-[#F2EFE8]"
          />
          <select
            value={segment}
            onChange={(e) => setSegment(e.target.value)}
            aria-label="Filter segment"
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 text-xs text-[#F2EFE8]"
          >
            <option value="">All Segments</option>
            <option value="MAINBOARD">Mainboard</option>
            <option value="SME">SME</option>
            <option value="ETF">ETF</option>
          </select>
          <InstrumentButton variant={viewMode === "map" ? "primary" : "secondary"} onClick={() => setViewMode("map")}>
            Sector Map
          </InstrumentButton>
          <InstrumentButton variant={viewMode === "table" ? "primary" : "secondary"} onClick={() => setViewMode("table")}>
            Accessible Table
          </InstrumentButton>
        </div>
      </div>

      {loading ? (
        <InstrumentSkeleton lines={6} />
      ) : viewMode === "map" ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
            <h2 className="mb-2 text-xs uppercase tracking-[0.08em] text-[#9A9FAE]">Turnover Weight by Sector (₹ Cr)</h2>
            <AtlasEChart
              height={320}
              option={{
                tooltip: { trigger: "item" },
                xAxis: { type: "category", data: sectors.map((s) => s[0]), axisLabel: { color: "#9A9FAE", rotate: 22 } },
                yAxis: { type: "value", axisLabel: { color: "#9A9FAE" }, splitLine: { lineStyle: { color: "#252A38" } } },
                series: [
                  {
                    type: "bar",
                    data: sectors.map((s) => ({
                      value: Number(s[1].turnover.toFixed(1)),
                      itemStyle: { color: s[1].avgChg >= 0 ? "#8FB4FF" : "#E8786B" },
                    })),
                  },
                ],
              }}
            />
          </div>
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
            <h2 className="mb-2 text-xs uppercase tracking-[0.08em] text-[#9A9FAE]">Top Turnover Movers</h2>
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {rows.slice(0, 16).map((r) => (
                <button
                  key={r.isin}
                  type="button"
                  onClick={() => setStage("company", r.isin, r.symbol)}
                  className="flex w-full items-center justify-between rounded-[6px] border border-[#252A38] bg-[#07080D] px-3 py-2 text-left text-xs hover:border-[#D8B878]"
                >
                  <div>
                    <div className="font-mono font-medium text-[#F2EFE8]">{r.symbol}</div>
                    <div className="text-[10px] text-[#9A9FAE]">{r.sector} · {r.isin}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div>{formatInr(r.close)}</div>
                    <div className={r.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>
                      {formatPercent(r.changePercent)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#252A38] bg-[#11131B]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#252A38] bg-[#171A24] font-mono text-[10px] uppercase text-[#9A9FAE]">
              <tr>
                <th className="p-2.5">Symbol</th>
                <th className="p-2.5">ISIN</th>
                <th className="p-2.5">Sector</th>
                <th className="p-2.5 text-right">Close</th>
                <th className="p-2.5 text-right">Chg %</th>
                <th className="p-2.5 text-right">Turnover Cr</th>
                <th className="p-2.5 text-right">Delivery %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#252A38]/50 font-mono">
              {rows.slice(0, 60).map((r) => (
                <tr
                  key={r.isin}
                  onClick={() => setStage("company", r.isin, r.symbol)}
                  className="cursor-pointer hover:bg-[#171A24]"
                >
                  <td className="p-2.5 font-medium text-[#D8B878]">{r.symbol}</td>
                  <td className="p-2.5 text-[#9A9FAE]">{r.isin}</td>
                  <td className="p-2.5 font-sans text-[#F2EFE8]">{r.sector}</td>
                  <td className="p-2.5 text-right">{formatInr(r.close)}</td>
                  <td className={`p-2.5 text-right ${r.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
                    {formatPercent(r.changePercent)}
                  </td>
                  <td className="p-2.5 text-right">{r.turnoverCr.toFixed(1)}</td>
                  <td className="p-2.5 text-right">{r.deliveryPct !== null ? `${r.deliveryPct.toFixed(1)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RadarStage() {
  const { setStage } = useAtlasStore();
  const [minChg, setMinChg] = useState(1.0);
  const [minDeliv, setMinDeliv] = useState(40.0);
  const [hits, setHits] = useState<RadarHit[]>([]);
  const [loading, setLoading] = useState(false);

  const runScan = async () => {
    setLoading(true);
    try {
      const res = await atlasApi.runScanner({
        logic: "AND",
        conditions: [
          { field: "changePercent", op: "gte", value: minChg },
          { field: "deliveryPct", op: "gte", value: minDeliv },
        ],
      });
      setHits(res.hits);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runScan();
  }, []);

  return (
    <div className="space-y-4" data-testid="stage-radar">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Opportunity Radar</h1>
          <p className="text-xs text-[#9A9FAE]">
            Quantitative scanner over official NSE EOD Cash + Delivery % — scores describe measured behaviour, never profit guarantees.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-[#9A9FAE]">
            Min Chg %
            <input
              type="number"
              step="0.5"
              value={minChg}
              onChange={(e) => setMinChg(Number(e.target.value))}
              className="w-16 rounded-[4px] border border-[#252A38] bg-[#11131B] px-2 py-1 font-mono text-[#F2EFE8]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#9A9FAE]">
            Min Delivery %
            <input
              type="number"
              step="5"
              value={minDeliv}
              onChange={(e) => setMinDeliv(Number(e.target.value))}
              className="w-16 rounded-[4px] border border-[#252A38] bg-[#11131B] px-2 py-1 font-mono text-[#F2EFE8]"
            />
          </label>
          <InstrumentButton onClick={runScan} disabled={loading}>
            {loading ? "Scanning..." : "Run Screen"}
          </InstrumentButton>
        </div>
      </div>

      {hits.length === 0 && !loading ? (
        <EmptyState title="No equities matched strict filters" detail="Relax minimum % change or delivery % criteria and run again." />
      ) : (
        <div className="divide-y divide-[#252A38] rounded-[8px] border border-[#252A38] bg-[#11131B]">
          {hits.slice(0, 30).map((h) => (
            <div key={h.instrumentId} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs hover:bg-[#171A24]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStage("company", h.instrumentId, h.symbol)}
                    className="font-mono text-sm font-medium text-[#D8B878] hover:underline"
                  >
                    {h.symbol}
                  </button>
                  <span className="text-[#F2EFE8]">{h.name}</span>
                  <StatusBadge status={h.dataType} label={h.dataFreshness} />
                </div>
                <p className="text-[#9A9FAE]">{h.supportingEvidence.join(" · ")}</p>
                <p className="text-[11px] text-[#E6A447]">Invalidation: {h.invalidationCondition}</p>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm text-[#F2EFE8]">{formatInr(h.lastPrice)}</div>
                <div className={h.changePercent >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}>{formatPercent(h.changePercent)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DerivativesStage() {
  const [underlying, setUnderlying] = useState("NIFTY");
  const [chain, setChain] = useState<OptionChainSnapshot | null>(null);
  const [ivShift, setIvShift] = useState(0);
  const [daysLeft, setDaysLeft] = useState(7);
  const [strategyKind, setStrategyKind] = useState<"bull_call" | "iron_condor" | "straddle">("bull_call");
  const [payoff, setPayoff] = useState<{ maxProfit: number | null; maxLoss: number | null; breakevens: number[]; payoffCurve: { spot: number; pnl: number }[] } | null>(null);

  useEffect(() => {
    atlasApi.optionChain(underlying).then(setChain).catch(() => setChain(null));
  }, [underlying]);

  const spot = chain?.spotPrice || 26000;
  const step = underlying === "BANKNIFTY" ? 200 : 100;
  const atm = Math.round(spot / step) * step;

  useEffect(() => {
    const legs =
      strategyKind === "bull_call"
        ? [
            { side: "BUY", optionType: "CE", strike: atm, premium: 210, qtyLots: 1 },
            { side: "SELL", optionType: "CE", strike: atm + step * 2, premium: 110, qtyLots: 1 },
          ]
        : strategyKind === "straddle"
          ? [
              { side: "BUY", optionType: "CE", strike: atm, premium: 210, qtyLots: 1 },
              { side: "BUY", optionType: "PE", strike: atm, premium: 195, qtyLots: 1 },
            ]
          : [
              { side: "SELL", optionType: "CE", strike: atm + step, premium: 150, qtyLots: 1 },
              { side: "BUY", optionType: "CE", strike: atm + step * 3, premium: 65, qtyLots: 1 },
              { side: "SELL", optionType: "PE", strike: atm - step, premium: 145, qtyLots: 1 },
              { side: "BUY", optionType: "PE", strike: atm - step * 3, premium: 60, qtyLots: 1 },
            ];
    atlasApi
      .evaluateStrategy({
        spot,
        lotSize: underlying === "BANKNIFTY" ? 30 : 75,
        daysToExpiry: Math.max(1, daysLeft),
        vol: Math.max(0.05, 0.14 + ivShift / 100),
        legs,
      })
      .then(setPayoff)
      .catch(() => {});
  }, [spot, step, atm, strategyKind, daysLeft, ivShift, underlying]);

  return (
    <div className="space-y-5" data-testid="stage-derivatives">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Derivatives & Black-Scholes Payoff Lab</h1>
          <p className="text-xs text-[#9A9FAE]">Official NSE FO Bhavcopy option chain + theoretical payoff/Greeks scenarios.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={underlying}
            onChange={(e) => setUnderlying(e.target.value)}
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-3 py-1.5 font-mono text-xs text-[#F2EFE8]"
          >
            <option value="NIFTY">NIFTY</option>
            <option value="BANKNIFTY">BANKNIFTY</option>
            <option value="FINNIFTY">FINNIFTY</option>
            <option value="RELIANCE">RELIANCE</option>
          </select>
          <select
            value={strategyKind}
            onChange={(e) => setStrategyKind(e.target.value as "bull_call" | "iron_condor" | "straddle")}
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-3 py-1.5 text-xs text-[#F2EFE8]"
          >
            <option value="bull_call">Bull Call Spread</option>
            <option value="iron_condor">Iron Condor</option>
            <option value="straddle">Long Straddle</option>
          </select>
        </div>
      </div>

      {payoff && (
        <div className="grid gap-4 lg:grid-cols-3 rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="space-y-3 text-xs">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#D8B878]">Scenario Sliders (Theoretical)</h2>
            <label className="block">
              <span className="text-[#9A9FAE]">Days to Expiry: {daysLeft}d</span>
              <input type="range" min={1} max={30} value={daysLeft} onChange={(e) => setDaysLeft(Number(e.target.value))} className="mt-1 w-full accent-[#D8B878]" />
            </label>
            <label className="block">
              <span className="text-[#9A9FAE]">IV Shift: {ivShift >= 0 ? `+${ivShift}` : ivShift}%</span>
              <input type="range" min={-8} max={15} value={ivShift} onChange={(e) => setIvShift(Number(e.target.value))} className="mt-1 w-full accent-[#D8B878]" />
            </label>
            <div className="grid grid-cols-2 gap-2 pt-2 font-mono">
              <div className="rounded bg-[#07080D] p-2">
                <div className="text-[10px] text-[#9A9FAE]">Max Profit</div>
                <div className="text-[#8FB4FF]">{payoff.maxProfit !== null ? formatInr(payoff.maxProfit) : "Unlimited"}</div>
              </div>
              <div className="rounded bg-[#07080D] p-2">
                <div className="text-[10px] text-[#9A9FAE]">Max Loss</div>
                <div className="text-[#E8786B]">{payoff.maxLoss !== null ? formatInr(payoff.maxLoss) : "Unlimited"}</div>
              </div>
            </div>
            <div className="font-mono text-[11px] text-[#9A9FAE]">Breakevens: {payoff.breakevens.join(", ") || "None"}</div>
          </div>

          <div className="lg:col-span-2">
            <AtlasEChart
              height={240}
              option={{
                tooltip: { trigger: "axis" },
                xAxis: { type: "category", data: payoff.payoffCurve.map((p) => p.spot), axisLabel: { color: "#9A9FAE" } },
                yAxis: { type: "value", axisLabel: { color: "#9A9FAE" }, splitLine: { lineStyle: { color: "#252A38" } } },
                series: [
                  {
                    type: "line",
                    smooth: false,
                    data: payoff.payoffCurve.map((p) => p.pnl),
                    lineStyle: { color: "#D8B878", width: 2 },
                    itemStyle: { color: "#D8B878" },
                  },
                ],
              }}
            />
          </div>
        </div>
      )}

      {chain && chain.strikes.length > 0 && (
        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-mono text-[#D8B878]">
              {chain.underlying} · Expiry {chain.expiry} · PCR(OI) {chain.pcrOi} · Max Pain {formatInr(chain.maxPain)}
            </span>
            <StatusBadge status={chain.dataType} label={chain.source} />
          </div>
          <div className="max-h-80 overflow-y-auto rounded-[6px] border border-[#252A38]">
            <table className="w-full text-right font-mono text-xs">
              <thead className="sticky top-0 bg-[#171A24] text-[10px] uppercase text-[#9A9FAE]">
                <tr>
                  <th className="p-2">Call OI</th>
                  <th className="p-2">Call IV</th>
                  <th className="p-2">Call LTP</th>
                  <th className="p-2 text-center text-[#D8B878]">Strike</th>
                  <th className="p-2">Put LTP</th>
                  <th className="p-2">Put IV</th>
                  <th className="p-2">Put OI</th>
                </tr>
              </thead>
              <tbody>
                {chain.strikes.slice(0, 24).map((s) => (
                  <tr key={s.strike} className="border-t border-[#252A38]/60 hover:bg-[#171A24]">
                    <td className="p-1.5 text-[#8FB4FF]">{s.callOi.toLocaleString("en-IN")}</td>
                    <td className="p-1.5 text-[#9A9FAE]">
                      {s.callIv && s.callIv > 0 ? `${(s.callIv < 2 ? s.callIv * 100 : s.callIv).toFixed(1)}%` : "—"}
                    </td>
                    <td className="p-1.5">{s.callLtp.toFixed(2)}</td>
                    <td className="p-1.5 text-center font-medium text-[#D8B878]">{s.strike}</td>
                    <td className="p-1.5">{s.putLtp.toFixed(2)}</td>
                    <td className="p-1.5 text-[#9A9FAE]">
                      {s.putIv && s.putIv > 0 ? `${(s.putIv < 2 ? s.putIv * 100 : s.putIv).toFixed(1)}%` : "—"}
                    </td>
                    <td className="p-1.5 text-[#E8786B]">{s.putOi.toLocaleString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function ReplayStage() {
  const { subjects } = useAtlasStore();
  const [symbol, setSymbol] = useState(subjects[0] || "RELIANCE");
  const [dates, setDates] = useState<string[]>([]);
  const [cursor, setCursor] = useState(5);
  const [data, setData] = useState<{ candles: { timestamp: string; timestampIst: string; open: number; high: number; low: number; close: number; volume: number }[]; futureBlocked: boolean; source: string } | null>(null);

  const loadReplay = async (sym: string, dt: string) => {
    const res = await atlasApi.replay(sym, dt);
    setDates(res.availableDates);
    setData(res);
  };

  useEffect(() => {
    loadReplay(symbol, "2026-12-22").catch(() => {});
  }, [symbol]);

  const currentCutoff = dates[Math.min(cursor, Math.max(0, dates.length - 1))] || "2026-12-22";

  return (
    <div className="space-y-4" data-testid="stage-replay">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Causal Market Replay</h1>
          <p className="text-xs text-[#9A9FAE]">
            Server-side date truncation guarantees future bars never enter the browser until stepped forward.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="w-36 rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 font-mono text-[#F2EFE8]"
          />
          <InstrumentButton
            variant="secondary"
            onClick={() => {
              const next = Math.max(1, cursor - 1);
              setCursor(next);
              if (dates[next]) loadReplay(symbol, dates[next]);
            }}
          >
            ← Prev Bar
          </InstrumentButton>
          <span className="font-mono text-[#D8B878]">{currentCutoff}</span>
          <InstrumentButton
            onClick={() => {
              const next = Math.min(dates.length - 1, cursor + 1);
              setCursor(next);
              if (dates[next]) loadReplay(symbol, dates[next]);
            }}
          >
            Step Forward →
          </InstrumentButton>
        </div>
      </div>

      {data && (
        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="mb-2 flex items-center justify-between text-xs">
            <StatusBadge status="HISTORICAL" label={`Future Blocked: ${String(data.futureBlocked)}`} />
            <span className="text-[#9A9FAE]">Visible bars: {data.candles.length} · {data.source}</span>
          </div>
          <AtlasChart candles={data.candles} chartType="hollow" height={380} />
        </div>
      )}
    </div>
  );
}
