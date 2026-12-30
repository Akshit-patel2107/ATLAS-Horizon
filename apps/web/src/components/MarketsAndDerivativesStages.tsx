"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { MarketIntelligenceSnapshot, OptionChainSnapshot, RadarHit } from "@atlas/contracts";
import { AtlasChart, AtlasEChart } from "@atlas/charts";
import { EmptyState, InstrumentButton, InstrumentSkeleton, StatusBadge } from "@atlas/ui";
import { directionGlyph, formatINR, formatPercentChange } from "@atlas/shared";
import { atlasApi, type UniverseEquityRow } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

// ─── 1. TODAY STAGE (Session Clock, Indexes, Heatmap, Top Gainers/Losers/Surges) ──
export function TodayStage({ onExplain }: { onExplain: (q: string) => void }) {
  const { setStage, publicMode } = useAtlasStore();
  const [intel, setIntel] = useState<MarketIntelligenceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (publicMode) {
      setLoading(false);
      setIntel(null);
      setErr("PUBLIC mode locks NSE/BSE prices. Use Trading Mirror, Journal, Thesis Tracker, or Filing Changes, or toggle Personal Mode in header.");
      return;
    }
    let active = true;
    setLoading(true);
    setErr(null);
    atlasApi
      .marketIntelligence()
      .then((mi) => { if (active) setIntel(mi); })
      .catch((e) => { if (active) setErr(e instanceof Error ? e.message : "Unavailable"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [publicMode]);

  if (loading) return <InstrumentSkeleton lines={6} />;
  if (err || !intel) {
    return (
      <EmptyState
        title={publicMode ? "PUBLIC Mode Active — Exchange Data Withheld" : "Market Snapshot Unavailable"}
        detail={err || "Unable to load NSE EOD archive."}
        action={<InstrumentButton onClick={() => setStage("journal")}>Open Trading Mirror & Risk Calculator</InstrumentButton>}
      />
    );
  }

  return (
    <div className="space-y-5" data-testid="stage-today">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2C2B28] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 text-[12.5px]">
            <span className="font-mono text-[#B99C72]">{intel.istClock || intel.asOfIst}</span>
            <StatusBadge status="eod" label={intel.sessionStatus || "EOD ARCHIVE"} source={intel.source} asOf={intel.asOfIst} />
            <span className="text-[#8A8782]">Regime: <strong className="text-[#EEEAE4]">{intel.regime?.classification}</strong></span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-medium text-[#EEEAE4]">Market Today — NSE Cash & Indices</h1>
        </div>
        <InstrumentButton variant="primary" size="sm" onClick={() => onExplain("Summarise NIFTY regime, 20D realised volatility, breadth, and top sectoral strength")}>
          Analyse Market
        </InstrumentButton>
      </div>

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 gap-px border border-[#2C2B28] bg-[#2C2B28] sm:grid-cols-3 lg:grid-cols-5 text-[13px]">
        <div className="bg-[#151515] px-3.5 py-3">
          <div className="text-[12px] text-[#8A8782]">NSE Breadth ({intel.breadth.universeSize})</div>
          <div className="mt-1.5 whitespace-nowrap font-mono text-[13px] min-[1420px]:text-[15px] 2xl:text-[16px] leading-snug tabular-nums">
            <span className="text-[#EEEAE4]">▲ {intel.breadth.advances}</span> / <span className="text-[#B8796A]">▼ {intel.breadth.declines}</span> / {intel.breadth.unchanged}
          </div>
          <div className="mt-0.5 text-[12px] text-[#8A8782]">A/D {intel.breadth.adRatio}</div>
        </div>
        <div className="bg-[#151515] px-4 py-3">
          <div className="text-[12px] text-[#8A8782]">India VIX / 20D Realised</div>
          <div className="mt-1.5 font-mono text-[17px] leading-snug text-[#EEEAE4] tabular-nums">
            {intel.volatility.indiaVix?.toFixed(2) ?? "—"} / {intel.volatility.realisedVol20d ? `${intel.volatility.realisedVol20d}%` : "—"}
          </div>
          <div className="mt-0.5 text-[12px] text-[#8A8782]">Annualised Nifty 50 Vol</div>
        </div>
        <div className="bg-[#151515] px-4 py-3">
          <div className="text-[12px] text-[#8A8782]">Top-10 Turnover Share</div>
          <div className="mt-1.5 font-mono text-[17px] leading-snug text-[#B99C72] tabular-nums">{intel.concentration.top10TurnoverSharePct ?? "—"}%</div>
          <div className="mt-0.5 text-[12px] text-[#8A8782]">Cash Market Concentration</div>
        </div>
        <div className="bg-[#151515] px-4 py-3">
          <div className="text-[12px] text-[#8A8782]">BSE SENSEX Status</div>
          <div className="mt-1.5 font-mono text-[13.5px] leading-snug text-[#D4A857]">Index pending BSE feed</div>
          <div className="mt-0.5 text-[12px] text-[#8A8782]">BSE cash ISIN closes synced</div>
        </div>
        <div className="col-span-2 sm:col-span-2 lg:col-span-1 bg-[#151515] px-4 py-3">
          <div className="text-[12px] text-[#8A8782]">Window Highs / Lows</div>
          <div className="mt-1.5 whitespace-nowrap font-mono text-[14.5px] xl:text-[16px] leading-snug tabular-nums">
            <span className="text-[#EEEAE4]">{intel.breadth.newHighs}H</span> / <span className="text-[#B8796A]">{intel.breadth.newLows}L</span>
          </div>
          <div className="mt-0.5 text-[12px] text-[#8A8782]">91-Session Archive</div>
        </div>
      </div>

      {/* Indices + Sector Heatmap */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="lg:col-span-5 border border-[#2C2B28] bg-[#151515]">
          <div className="flex items-center justify-between border-b border-[#2C2B28] px-4 py-2.5 text-[12.5px] text-[#8A8782]">
            <span className="font-medium text-[#EEEAE4]">Benchmark & Sector Indices</span>
            <span>EOD Close ({intel.asOfIst.slice(0, 10)})</span>
          </div>
          <div className="max-h-[380px] overflow-x-auto overflow-y-auto">
            <table className="w-full font-mono text-[13.5px]">
              <thead className="border-b border-[#2C2B28]/70 bg-[#1C1C1C]/50 text-[11.5px] text-[#8A8782]">
                <tr className="h-[32px]">
                  <th className="px-4 text-left font-sans font-medium">Index</th>
                  <th className="px-3 text-right font-sans font-medium">Close</th>
                  <th className="px-4 text-right font-sans font-medium">1D Change</th>
                </tr>
              </thead>
              <tbody>
                {intel.indices.map((idx) => (
                  <tr key={idx.instrumentId} className="h-[38px] border-b border-[#2C2B28]/50 hover:bg-[#1C1C1C]">
                    <td className="min-w-[155px] px-4 font-sans text-[13.5px] text-[#EEEAE4]">{idx.payload.name || idx.instrumentId}</td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums text-[#EEEAE4]">{idx.payload.lastPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className={`whitespace-nowrap px-4 text-right tabular-nums ${idx.payload.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>
                      {directionGlyph(idx.payload.changePercent)} {formatPercentChange(idx.payload.changePercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-7 border border-[#2C2B28] bg-[#151515]">
          <div className="flex items-center justify-between border-b border-[#2C2B28] px-4 py-2.5 text-[12.5px]">
            <span className="font-medium text-[#EEEAE4]">Sector Relative Strength Map (91D RS vs Nifty 50)</span>
            <button type="button" onClick={() => setStage("universe")} className="text-[#B99C72] hover:underline">Open Universe →</button>
          </div>
          <div className="px-3 py-3">
            <AtlasEChart
              height={340}
              option={{
                tooltip: { trigger: "axis" },
                grid: { left: 132, right: 32, top: 14, bottom: 28, containLabel: false },
                xAxis: { type: "value", axisLabel: { color: "#8A8782", fontSize: 12, formatter: "{value}%" }, splitLine: { lineStyle: { color: "#2C2B28" } } },
                yAxis: { type: "category", data: intel.sectors.map((s) => s.name.replace("Nifty ", "")), axisLabel: { color: "#EEEAE4", fontSize: 12, margin: 12 } },
                series: [{
                  type: "bar",
                  barMaxWidth: 16,
                  data: intel.sectors.map((s) => ({ value: s.relativeStrength, itemStyle: { color: s.relativeStrength >= 0 ? "#EEEAE4" : "#B8796A" } })),
                }],
              }}
            />
          </div>
        </section>
      </div>

      {/* Top Gainers / Top Losers / Volume Surges */}
      <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3 text-[13.5px]">
        {[
          { title: "Top Gainers (Liquid >= ₹5Cr)", rows: intel.topGainers || [], mode: "chg" },
          { title: "Top Losers (Liquid >= ₹5Cr)", rows: intel.topLosers || [], mode: "chg" },
          { title: "Volume Surges (vs Archive Avg)", rows: intel.volumeSurges || [], mode: "vol" },
        ].map((tbl) => (
          <div key={tbl.title} className="border border-[#2C2B28] bg-[#151515]">
            <div className="border-b border-[#2C2B28] px-4 py-2.5 text-[12.5px] font-medium text-[#B99C72]">{tbl.title}</div>
            <div className="overflow-x-auto">
              <table className="w-full font-mono text-[13.5px]">
                <thead className="border-b border-[#2C2B28]/70 bg-[#1C1C1C]/50 text-[11.5px] text-[#8A8782]">
                  <tr className="h-[32px]">
                    <th className="px-4 text-left font-sans font-medium">Symbol</th>
                    <th className="px-3 text-right font-sans font-medium">Price</th>
                    <th className="px-4 text-right font-sans font-medium">{tbl.mode === "vol" ? "Rel Vol" : "1D %"}</th>
                  </tr>
                </thead>
                <tbody>
                  {tbl.rows.slice(0, 8).map((r) => (
                    <tr key={r.isin} onClick={() => setStage("company", r.isin, r.symbol)} className="h-[38px] cursor-pointer border-b border-[#2C2B28]/50 hover:bg-[#1C1C1C]">
                      <td className="px-4 font-medium text-[#EEEAE4]">{r.symbol}</td>
                      <td className="whitespace-nowrap px-3 text-right tabular-nums text-[#EEEAE4]">{formatINR(r.close)}</td>
                      <td className={`whitespace-nowrap px-4 text-right tabular-nums ${tbl.mode === "vol" ? "text-[#B99C72]" : r.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>
                        {tbl.mode === "vol" ? `${r.relativeVolume.toFixed(1)}×` : formatPercentChange(r.changePercent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── 2. UNIVERSE STAGE (Sqrt-Scaled Treemap + Breadcrumb + Virtualised Sortable Table) ──
export function UniverseStage() {
  const { setStage, publicMode } = useAtlasStore();
  const [segment, setSegment] = useState("");
  const [fnoOnly, setFnoOnly] = useState(false);
  const [minTurnCr, setMinTurnCr] = useState(0);
  const [filterQ, setFilterQ] = useState("");
  const [selectedSector, setSelectedSector] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState<"turnoverCr" | "changePercent" | "close" | "deliveryPct">("turnoverCr");
  const [sortAsc, setSortAsc] = useState(false);
  const [data, setData] = useState<{ tradeDate: string | null; count: number; items: UniverseEquityRow[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (publicMode) { setLoading(false); setData(null); return; }
    let active = true;
    setLoading(true);
    atlasApi.universe(segment, 500)
      .then((res) => { if (active) setData(res); })
      .catch(() => { if (active) setData(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [segment, publicMode]);

  const rows = useMemo(() => {
    const base = (data?.items || []).filter((r) => {
      if (selectedSector && r.sector !== selectedSector) return false;
      if (fnoOnly && !r.hasFno) return false;
      if (r.turnoverCr < minTurnCr) return false;
      if (filterQ.trim()) {
        const q = filterQ.toLowerCase();
        if (!r.symbol.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q) && !r.isin.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    return [...base].sort((a, b) => {
      const av = Number(a[sortCol] || 0);
      const bv = Number(b[sortCol] || 0);
      return sortAsc ? av - bv : bv - av;
    });
  }, [data, selectedSector, fnoOnly, minTurnCr, filterQ, sortCol, sortAsc]);

  // Square-root scaled Treemap data so no single mega-cap or unmapped bucket crushes other sectors!
  const treemapSeries = useMemo(() => {
    const bySec = new Map<string, UniverseEquityRow[]>();
    for (const r of data?.items || []) {
      if (fnoOnly && !r.hasFno) continue;
      const arr = bySec.get(r.sector) || [];
      arr.push(r);
      bySec.set(r.sector, arr);
    }
    return Array.from(bySec.entries()).map(([sec, items]) => ({
      name: sec,
      children: items.slice(0, 18).map((it) => {
        const c = it.changePercent;
        const color = c >= 2 ? "#EEEAE4" : c > 0 ? "#8A8782" : c <= -2 ? "#B8796A" : c < 0 ? "#8A5348" : "#242320";
        return {
          name: it.symbol,
          isin: it.isin,
          sectorName: sec,
          rawTurnover: it.turnoverCr,
          changePct: c,
          value: [Number(Math.sqrt(Math.max(1, it.turnoverCr)).toFixed(2)), c],
          itemStyle: { color, borderColor: "#0D0D0D", borderWidth: 1 },
        };
      }),
    }));
  }, [data, fnoOnly]);

  if (publicMode) {
    return <EmptyState title="Universe Locked in PUBLIC Mode" detail="NSE/BSE Treemap and cash turnover tables require exchange licences for public display. Switch to Personal Mode in top bar." />;
  }

  return (
    <div className="space-y-3" data-testid="stage-universe">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Market Universe — Sector Treemap & Screened Table</h1>
          <div className="flex items-center gap-2 text-[12px] text-[#8A8782]">
            <span>Breadcrumbs:</span>
            <button type="button" onClick={() => setSelectedSector(null)} className="text-[#B99C72] hover:underline">All Sectors</button>
            {selectedSector && <span>/ {selectedSector}</span>}
            <span>· Size = √Turnover (prevents single-stock domination) · Scale: −2% Clay → 0 → +2% Ivory</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <input value={filterQ} onChange={(e) => setFilterQ(e.target.value)} placeholder="Search ticker / ISIN..." className="w-40 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]" />
          <select value={segment} onChange={(e) => setSegment(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]">
            <option value="">All Segments</option><option value="MAINBOARD">Mainboard</option><option value="SME">SME</option><option value="ETF">ETF</option>
          </select>
          <select value={minTurnCr} onChange={(e) => setMinTurnCr(Number(e.target.value))} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]">
            <option value={0}>Any Turnover</option><option value={50}>&gt;= ₹50 Cr</option><option value={200}>&gt;= ₹200 Cr</option>
          </select>
          <label className="flex items-center gap-1 text-[12px] text-[#8A8782]">
            <input type="checkbox" checked={fnoOnly} onChange={(e) => setFnoOnly(e.target.checked)} /> F&O Only
          </label>
        </div>
      </div>

      {loading ? <InstrumentSkeleton lines={6} /> : (
        <div className="grid gap-3 xl:grid-cols-12">
          {/* Treemap Left */}
          <div className="xl:col-span-6 border border-[#2C2B28] bg-[#151515] p-2">
            <div className="mb-1 flex flex-wrap gap-1 px-1">
              {Array.from(new Set((data?.items || []).map((x) => x.sector))).slice(0, 10).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedSector((prev) => (prev === sec ? null : sec))}
                  className={`rounded-[2px] border px-1.5 py-0.5 text-[11px] ${selectedSector === sec ? "border-[#B99C72] text-[#B99C72]" : "border-[#2C2B28] text-[#8A8782]"}`}
                >
                  {sec}
                </button>
              ))}
            </div>
            <AtlasEChart
              height={460}
              option={{
                tooltip: {
                  formatter: (raw: unknown) => {
                    const info = raw as { name?: string; data?: { rawTurnover?: number; changePct?: number; sectorName?: string } };
                    return info.data?.rawTurnover !== undefined
                      ? `<b>${info.name}</b> (${info.data.sectorName})<br/>Turnover: ₹${info.data.rawTurnover} Cr<br/>Chg: ${info.data.changePct}%`
                      : String(info.name || "");
                  },
                },
                series: [{
                  type: "treemap",
                  roam: false,
                  nodeClick: "zoomToNode",
                  breadcrumb: { show: true, itemStyle: { color: "#1C1C1C", borderColor: "#2C2B28", textStyle: { color: "#B99C72" } } },
                  label: { show: true, color: "#EEEAE4", fontSize: 12 },
                  upperLabel: { show: true, height: 22, color: "#B99C72", backgroundColor: "#0D0D0D" },
                  data: selectedSector ? treemapSeries.filter((s) => s.name === selectedSector) : treemapSeries,
                }],
              }}
            />
          </div>

          {/* Sortable Dense Virtualised Table Right */}
          <div className="xl:col-span-6 max-h-[510px] overflow-y-auto border border-[#2C2B28] bg-[#151515]">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 z-10 border-b border-[#2C2B28] bg-[#1C1C1C] font-mono text-[12px] text-[#8A8782]">
                <tr className="h-[32px]">
                  <th className="px-2">Symbol</th>
                  <th className="px-2">Sector</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => { setSortCol("close"); setSortAsc((s) => !s); }}>Close</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => { setSortCol("changePercent"); setSortAsc((s) => !s); }}>Chg %</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => { setSortCol("turnoverCr"); setSortAsc((s) => !s); }}>Turn Cr</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => { setSortCol("deliveryPct"); setSortAsc((s) => !s); }}>Deliv %</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {rows.slice(0, 150).map((r) => (
                  <tr key={r.isin} onClick={() => setStage("company", r.isin, r.symbol)} className="h-[31px] cursor-pointer border-b border-[#2C2B28]/50 hover:bg-[#1C1C1C]">
                    <td className="px-2 font-medium text-[#B99C72]">{r.symbol}</td>
                    <td className="px-2 font-sans text-[12px] text-[#8A8782]">{r.sector}</td>
                    <td className="px-2 text-right">{formatINR(r.close)}</td>
                    <td className={`px-2 text-right ${r.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>{formatPercentChange(r.changePercent)}</td>
                    <td className="px-2 text-right">{r.turnoverCr.toFixed(1)}</td>
                    <td className="px-2 text-right">{r.deliveryPct !== null ? `${r.deliveryPct.toFixed(1)}%` : "—"}</td>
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

// ─── 3. SCREENER & RADAR (AND/OR Builder + Sortable 32px Table + Matched Values) ──
export function RadarStage() {
  const { setStage, publicMode } = useAtlasStore();
  const [logic, setLogic] = useState<"AND" | "OR">("AND");
  const [minChg, setMinChg] = useState(1.0);
  const [minDeliv, setMinDeliv] = useState(40.0);
  const [minTurn, setMinTurn] = useState(20.0);
  const [hits, setHits] = useState<RadarHit[]>([]);
  const [sortCol, setSortCol] = useState<"changePercent" | "lastPrice">("changePercent");
  const [loading, setLoading] = useState(false);

  const runScan = async () => {
    if (publicMode) return;
    setLoading(true);
    try {
      const res = await atlasApi.runScanner({
        logic,
        conditions: [
          { field: "changePercent", op: "gte", value: minChg },
          { field: "deliveryPct", op: "gte", value: minDeliv },
          { field: "turnoverCr", op: "gte", value: minTurn },
        ],
      });
      setHits(res.hits);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { runScan(); }, [publicMode]);

  if (publicMode) return <EmptyState title="Exchange Screener Locked in PUBLIC Mode" detail="Use Proof Check & Research Lab rules over your CSV files, or switch to Personal Mode." />;

  const sorted = [...hits].sort((a, b) => Number(b[sortCol] || 0) - Number(a[sortCol] || 0));

  return (
    <div className="space-y-3" data-testid="stage-radar">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Screener & Opportunity Radar ({hits.length} matches)</h1>
          <p className="text-[12px] text-[#8A8782]">Measured NSE EOD Cash & Delivery conditions only — never a profit probability claim.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select value={logic} onChange={(e) => setLogic(e.target.value as "AND" | "OR")} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 font-mono text-[#B99C72]">
            <option value="AND">Match ALL (AND)</option><option value="OR">Match ANY (OR)</option>
          </select>
          <label className="text-[12px] text-[#8A8782]">Chg% &ge; <input type="number" step="0.5" value={minChg} onChange={(e) => setMinChg(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Deliv% &ge; <input type="number" step="5" value={minDeliv} onChange={(e) => setMinDeliv(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Turn Cr &ge; <input type="number" step="10" value={minTurn} onChange={(e) => setMinTurn(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5 font-mono text-[#EEEAE4]" /></label>
          <InstrumentButton variant="primary" size="sm" onClick={runScan} disabled={loading}>{loading ? "Scanning…" : "Run Screen"}</InstrumentButton>
        </div>
      </div>

      {hits.length === 0 && !loading ? (
        <EmptyState title="No Securities Matched Current Rules" detail="Adjust minimum Change %, Delivery %, or Turnover thresholds and re-run." />
      ) : (
        <div className="grid gap-3 xl:grid-cols-12">
          {/* Prompt 5.3: Radial Signal Field beside sortable list */}
          <div className="xl:col-span-4 border border-[#2C2B28] bg-[#151515] p-3 flex flex-col justify-between" data-testid="radar-radial-field">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#EEEAE4]">Radial Signal Field</span>
              <span className="font-mono text-[#8A8782]">Closer = Stronger</span>
            </div>
            <svg viewBox="0 0 260 260" className="mx-auto my-2 w-full max-w-[260px]" aria-label="Radial signal strength field">
              {[36, 72, 108].map((rad) => (
                <circle key={rad} cx="130" cy="130" r={rad} fill="none" stroke="#2C2B28" strokeDasharray={rad === 72 ? "3 3" : undefined} />
              ))}
              <line x1="130" y1="14" x2="130" y2="246" stroke="#2C2B28" />
              <line x1="14" y1="130" x2="246" y2="130" stroke="#2C2B28" />
              <circle cx="130" cy="130" r="3" fill="#B99C72" />
              {sorted.slice(0, 28).map((h, i) => {
                const deliv = Number(h.metricValues?.deliveryPct ?? 45);
                const strength = Math.min(1, (Math.abs(h.changePercent) * 6 + deliv * 0.4) / 80);
                const rDist = 104 - strength * 76;
                const ang = ((i * 137.5) * Math.PI) / 180;
                const cx = 130 + Math.cos(ang) * rDist;
                const cy = 130 + Math.sin(ang) * rDist;
                const up = h.changePercent >= 0;
                return (
                  <g key={h.instrumentId} onClick={() => setStage("company", h.instrumentId, h.symbol)} className="cursor-pointer">
                    <circle cx={cx} cy={cy} r={i < 6 ? 4.5 : 3} fill={up ? "#EEEAE4" : "#B8796A"} stroke="#0D0D0D" strokeWidth="1" />
                    {i < 6 && (
                      <text x={cx + 6} y={cy + 3} fill="#B99C72" fontSize="9" fontFamily="monospace">{h.symbol}</text>
                    )}
                  </g>
                );
              })}
            </svg>
            <div className="flex justify-between font-mono text-[11px] text-[#8A8782]">
              <span>● Ivory: Gain + Deliv</span>
              <span>● Clay: Decline / Pressure</span>
            </div>
          </div>

          <div className="xl:col-span-8 max-h-[560px] overflow-y-auto border border-[#2C2B28] bg-[#151515]">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-[#1C1C1C] font-mono text-[12px] text-[#8A8782]">
                <tr className="h-[32px] border-b border-[#2C2B28]">
                  <th className="px-3">Symbol</th><th className="px-2">Sector</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => setSortCol("lastPrice")}>Close ₹</th>
                  <th className="px-2 text-right cursor-pointer" onClick={() => setSortCol("changePercent")}>Chg %</th>
                  <th className="px-2 text-right">Deliv %</th><th className="px-2 text-right">Turn Cr</th>
                  <th className="px-3">Invalidation / Caveat</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {sorted.map((h) => (
                  <tr key={h.instrumentId} onClick={() => setStage("company", h.instrumentId, h.symbol)} className="h-[33px] cursor-pointer border-b border-[#2C2B28]/50 hover:bg-[#1C1C1C]">
                    <td className="px-3 text-[#B99C72]">{h.symbol}</td>
                    <td className="px-2 font-sans text-[12px] text-[#8A8782]">{h.sector || "—"}</td>
                    <td className="px-2 text-right">{formatINR(h.lastPrice)}</td>
                    <td className={`px-2 text-right ${h.changePercent >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>{formatPercentChange(h.changePercent)}</td>
                    <td className="px-2 text-right">{String(h.metricValues?.deliveryPct ?? "—")}%</td>
                    <td className="px-2 text-right">{String(h.metricValues?.turnoverCr ?? "—")}</td>
                    <td className="px-3 font-sans text-[12px] text-[#D4A857]">{h.invalidationCondition}</td>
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

// ─── 4. DERIVATIVES STAGE (Expiry Selector + Parity IV + OI by Strike Chart + Payoff) ──
export function DerivativesStage() {
  const { publicMode } = useAtlasStore();
  const [underlying, setUnderlying] = useState("NIFTY");
  const [expiry, setExpiry] = useState<string | undefined>(undefined);
  const [chain, setChain] = useState<(OptionChainSnapshot & { availableExpiries?: string[]; forwardPrice?: number }) | null>(null);
  const [ivShift, setIvShift] = useState(0);
  const [daysLeft, setDaysLeft] = useState(7);
  const [strategyKind, setStrategyKind] = useState<"bull_call" | "iron_condor" | "straddle">("bull_call");
  const [payoff, setPayoff] = useState<{ maxProfit: number | null; maxLoss: number | null; breakevens: number[]; payoffCurve: { spot: number; pnl: number }[] } | null>(null);

  useEffect(() => {
    if (publicMode) { setChain(null); return; }
    atlasApi.optionChain(underlying, expiry).then((c) => { setChain(c); setDaysLeft(c.daysToExpiry || 7); }).catch(() => setChain(null));
  }, [underlying, expiry, publicMode]);

  const spot = chain?.spotPrice || 26000;
  const step = underlying === "BANKNIFTY" ? 200 : 100;
  const atm = Math.round(spot / step) * step;

  useEffect(() => {
    if (publicMode) return;
    const legs = strategyKind === "bull_call"
      ? [{ side: "BUY", optionType: "CE", strike: atm, premium: 210, qtyLots: 1 }, { side: "SELL", optionType: "CE", strike: atm + step * 2, premium: 110, qtyLots: 1 }]
      : strategyKind === "straddle"
        ? [{ side: "BUY", optionType: "CE", strike: atm, premium: 210, qtyLots: 1 }, { side: "BUY", optionType: "PE", strike: atm, premium: 195, qtyLots: 1 }]
        : [
            { side: "SELL", optionType: "CE", strike: atm + step, premium: 150, qtyLots: 1 }, { side: "BUY", optionType: "CE", strike: atm + step * 3, premium: 65, qtyLots: 1 },
            { side: "SELL", optionType: "PE", strike: atm - step, premium: 145, qtyLots: 1 }, { side: "BUY", optionType: "PE", strike: atm - step * 3, premium: 60, qtyLots: 1 },
          ];
    atlasApi.evaluateStrategy({ spot, lotSize: underlying === "BANKNIFTY" ? 30 : 75, daysToExpiry: Math.max(1, daysLeft), vol: Math.max(0.05, 0.14 + ivShift / 100), legs }).then(setPayoff).catch(() => {});
  }, [spot, step, atm, strategyKind, daysLeft, ivShift, underlying, publicMode]);

  if (publicMode) return <EmptyState title="Option Chains Locked in PUBLIC Mode" detail="NSE FO Bhavcopy requires exchange distribution rights for public apps. Switch to Personal Mode." />;

  return (
    <div className="space-y-4" data-testid="stage-derivatives">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Derivatives, OI Concentration & Payoff</h1>
          <p className="text-[12px] text-[#8A8782]">
            NSE FO Bhavcopy EOD · Synthetic F={chain?.forwardPrice ?? spot} · PCR(OI) {chain?.pcrOi ?? "—"} · Max Pain {chain ? formatINR(chain.maxPain) : "—"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select value={underlying} onChange={(e) => { setUnderlying(e.target.value); setExpiry(undefined); }} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2.5 py-1 font-mono text-[#EEEAE4]">
            <option value="NIFTY">NIFTY</option><option value="BANKNIFTY">BANKNIFTY</option><option value="FINNIFTY">FINNIFTY</option><option value="RELIANCE">RELIANCE</option>
          </select>
          {chain?.availableExpiries && (
            <select value={chain.expiry} onChange={(e) => setExpiry(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2.5 py-1 font-mono text-[#B99C72]">
              {chain.availableExpiries.map((ex) => <option key={ex} value={ex}>{ex}</option>)}
            </select>
          )}
          <select value={strategyKind} onChange={(e) => setStrategyKind(e.target.value as "bull_call" | "iron_condor" | "straddle")} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2.5 py-1 text-[#EEEAE4]">
            <option value="bull_call">Bull Call Spread</option><option value="iron_condor">Iron Condor</option><option value="straddle">Long Straddle</option>
          </select>
        </div>
      </div>

      {/* OI by Strike ECharts + Theoretical Payoff side-by-side */}
      <div className="grid gap-4 lg:grid-cols-2">
        {chain && (
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="mb-1 text-[12px] text-[#8A8782]">Open Interest by Strike (Ivory=Call OI · Clay=Put OI)</div>
            <AtlasEChart
              height={220}
              option={{
                tooltip: { trigger: "axis" },
                grid: { left: 60, right: 20, top: 15, bottom: 25 },
                xAxis: { type: "category", data: chain.strikes.map((s) => s.strike), axisLabel: { color: "#8A8782", fontSize: 11 } },
                yAxis: { type: "value", axisLabel: { color: "#8A8782", fontSize: 11 }, splitLine: { lineStyle: { color: "#2C2B28" } } },
                series: [
                  { name: "Call OI", type: "bar", data: chain.strikes.map((s) => s.callOi), itemStyle: { color: "#EEEAE4" } },
                  { name: "Put OI", type: "bar", data: chain.strikes.map((s) => s.putOi), itemStyle: { color: "#B8796A" } },
                ],
              }}
            />
          </div>
        )}

        {payoff && (
          <div className="border border-[#2C2B28] bg-[#151515] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="text-[#B99C72]">Payoff Simulation (Max {payoff.maxProfit !== null ? formatINR(payoff.maxProfit) : "∞"} / Loss {payoff.maxLoss !== null ? formatINR(payoff.maxLoss) : "∞"} · BE: {payoff.breakevens.join(", ")})</span>
              <span className="font-mono text-[#8A8782]">DTE {daysLeft}d · IV {ivShift >= 0 ? `+${ivShift}` : ivShift}%</span>
            </div>
            <div className="flex gap-4 text-[12px] text-[#8A8782]">
              <label className="flex-1">DTE: <input type="range" min={1} max={30} value={daysLeft} onChange={(e) => setDaysLeft(Number(e.target.value))} className="w-24 accent-[#B99C72]" /></label>
              <label className="flex-1">IV Shift: <input type="range" min={-8} max={15} value={ivShift} onChange={(e) => setIvShift(Number(e.target.value))} className="w-24 accent-[#B99C72]" /></label>
            </div>
            <AtlasEChart
              height={170}
              option={{
                tooltip: { trigger: "axis" },
                grid: { left: 55, right: 15, top: 10, bottom: 22 },
                xAxis: { type: "category", data: payoff.payoffCurve.map((p) => p.spot), axisLabel: { color: "#8A8782", fontSize: 11 } },
                yAxis: { type: "value", axisLabel: { color: "#8A8782", fontSize: 11 }, splitLine: { lineStyle: { color: "#2C2B28" } } },
                series: [{ type: "line", data: payoff.payoffCurve.map((p) => p.pnl), lineStyle: { color: "#B99C72", width: 2 }, itemStyle: { color: "#B99C72" } }],
              }}
            />
          </div>
        )}
      </div>

      {chain && (
        <div className="max-h-72 overflow-y-auto border border-[#2C2B28] bg-[#151515]">
          <table className="w-full text-right font-mono text-[13px]">
            <thead className="sticky top-0 bg-[#1C1C1C] text-[12px] text-[#8A8782]">
              <tr className="h-[32px] border-b border-[#2C2B28]">
                <th className="px-2">Call OI</th><th className="px-2">Call Delta</th><th className="px-2">Call IV</th><th className="px-2">Call LTP</th>
                <th className="px-2 text-center text-[#B99C72]">Strike</th>
                <th className="px-2">Put LTP</th><th className="px-2">Put IV</th><th className="px-2">Put Delta</th><th className="px-2">Put OI</th>
              </tr>
            </thead>
            <tbody>
              {chain.strikes.map((s) => (
                <tr key={s.strike} className={`h-[30px] border-t border-[#2C2B28]/60 hover:bg-[#1C1C1C] ${Math.abs(s.strike - atm) <= step / 2 ? "bg-[#1C1C1C]" : ""}`}>
                  <td className="px-2 text-[#EEEAE4]">{s.callOi.toLocaleString("en-IN")}</td>
                  <td className="px-2 text-[#8A8782]">{s.callGreeks?.delta?.toFixed(2) ?? "—"}</td>
                  <td className="px-2 text-[#8A8782]">{s.callIv && s.callIv > 0 ? `${s.callIv.toFixed(1)}%` : "N/A"}</td>
                  <td className="px-2">{s.callLtp.toFixed(2)}</td>
                  <td className="px-2 text-center font-medium text-[#B99C72]">{s.strike}</td>
                  <td className="px-2">{s.putLtp.toFixed(2)}</td>
                  <td className="px-2 text-[#8A8782]">{s.putIv && s.putIv > 0 ? `${s.putIv.toFixed(1)}%` : "N/A"}</td>
                  <td className="px-2 text-[#8A8782]">{s.putGreeks?.delta?.toFixed(2) ?? "—"}</td>
                  <td className="px-2 text-[#B8796A]">{s.putOi.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── 5. REPLAY & SIMULATED ORDER TAPE (Strict Server Cutoff, Simulated Only) ──
export function ReplayStage() {
  const { subjects, publicMode, token } = useAtlasStore();
  const [symbol, setSymbol] = useState(subjects[0] || "RELIANCE");
  const [dates, setDates] = useState<string[]>([]);
  const [cursor, setCursor] = useState(35);
  const [data, setData] = useState<{ candles: { timestamp: string; timestampIst: string; open: number; high: number; low: number; close: number; volume: number }[]; futureBlocked: boolean; source: string } | null>(null);
  const [simOrders, setSimOrders] = useState<Record<string, unknown>[]>([]);
  const [qty, setQty] = useState(10);

  const loadReplay = async (sym: string, dt: string) => {
    const res = await atlasApi.replay(sym, dt);
    setDates(res.availableDates);
    setData(res);
  };

  useEffect(() => {
    if (publicMode) { setData(null); return; }
    loadReplay(symbol, "2026-11-18").catch(() => {});
    if (token) atlasApi.paperOrders(token).then(setSimOrders).catch(() => {});
  }, [symbol, publicMode, token]);

  if (publicMode) return <EmptyState title="Market Replay Locked in PUBLIC Mode" detail="Replay & virtual simulation over NSE/BSE bars are disabled in PUBLIC mode per SEBI virtual-trading compliance." />;

  const cutoff = dates[Math.min(cursor, Math.max(0, dates.length - 1))] || "2026-11-18";

  return (
    <div className="space-y-3" data-testid="stage-replay">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Causal Market Replay</h1>
            <StatusBadge status="simulated" label="SIMULATED REPLAY · NO REAL ORDERS" />
          </div>
          <p className="text-[12px] text-[#8A8782]">Server truncates all bars &gt; {cutoff} so zero future candles reach browser state.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-32 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 font-mono text-[#EEEAE4]" />
          <InstrumentButton size="sm" onClick={() => { const nx = Math.max(10, cursor - 1); setCursor(nx); if (dates[nx]) loadReplay(symbol, dates[nx]); }}>← Prev</InstrumentButton>
          <span className="font-mono text-[#B99C72]">{cutoff} ({cursor + 1}/{dates.length})</span>
          <InstrumentButton size="sm" onClick={() => { const nx = Math.min(dates.length - 1, cursor + 1); setCursor(nx); if (dates[nx]) loadReplay(symbol, dates[nx]); }}>Next Bar →</InstrumentButton>
          <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 font-mono text-[#EEEAE4]" />
          <InstrumentButton
            size="sm"
            variant="primary"
            onClick={async () => {
              const lastPx = data?.candles.at(-1)?.close || 0;
              if (token) {
                await atlasApi.placePaperOrder(token, { instrumentId: symbol, side: "BUY", orderType: "MARKET", quantity: qty });
                setSimOrders(await atlasApi.paperOrders(token));
              } else {
                setSimOrders((prev) => [{ id: Date.now(), instrumentId: symbol, side: "BUY", quantity: qty, fillPrice: lastPx, status: "FILLED", dataType: "SIMULATED" }, ...prev]);
              }
            }}
          >
            Log Simulated Entry
          </InstrumentButton>
        </div>
      </div>

      {data && (
        <AtlasChart symbolLabel={symbol} candles={data.candles} chartType="hollow" showSubPane="none" height={370} />
      )}

      {simOrders.length > 0 && (
        <table className="w-full border border-[#2C2B28] bg-[#151515] font-mono text-[13px]">
          <thead className="bg-[#1C1C1C] text-left text-[12px] text-[#8A8782]">
            <tr className="h-[30px]"><th className="px-3">Instrument</th><th className="px-2">Side</th><th className="px-2">Qty</th><th className="px-2 text-right">Simulated Fill ₹</th><th className="px-3 text-right">Mode</th></tr>
          </thead>
          <tbody>
            {simOrders.slice(0, 8).map((o) => (
              <tr key={String(o.id)} className="h-[30px] border-t border-[#2C2B28]">
                <td className="px-3 text-[#B99C72]">{String(o.instrumentId)}</td>
                <td className="px-2 text-[#EEEAE4]">{String(o.side)}</td>
                <td className="px-2">{String(o.quantity)}</td>
                <td className="px-2 text-right">{formatINR(Number(o.fillPrice || 0))}</td>
                <td className="px-3 text-right"><StatusBadge status="simulated" label="SIMULATED" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
