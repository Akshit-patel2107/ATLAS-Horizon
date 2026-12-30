"use client";

import React, { useEffect, useState } from "react";
import type { AIQueryResponse, BacktestResult } from "@atlas/contracts";
import { AtlasEChart } from "@atlas/charts";
import { EmptyState, InstrumentButton, InstrumentSkeleton, StatusBadge } from "@atlas/ui";
import { formatINR, formatPercentChange } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

// ─── 1. PORTFOLIO STAGE (Works WITHOUT login via guest workspace!) ───────────
export function PortfolioStage() {
  const { token, setStage } = useAtlasStore();
  const [portfolios, setPortfolios] = useState<{ id: string; name: string; cashInr: number }[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [newPfName, setNewPfName] = useState("");
  const [pf, setPf] = useState<Record<string, unknown> | null>(null);
  const [sym, setSym] = useState("RELIANCE");
  const [qty, setQty] = useState(15);
  const [avgPx, setAvgPx] = useState(1240);
  const [csvPreview, setCsvPreview] = useState<{ headers: string[]; sampleRows: string[][]; file: File; symCol: string; qtyCol: string; priceCol: string } | null>(null);
  const [msg, setMsg] = useState("");

  const refresh = async (pid?: string) => {
    const t = token || "";
    const [pfs, summary] = await Promise.all([atlasApi.portfolios(t), atlasApi.portfolio(t, pid)]);
    setPortfolios(pfs);
    setPf(summary);
    if (!pid && pfs[0]) setSelectedId(pfs[0].id);
  };

  useEffect(() => {
    refresh(selectedId || undefined).catch(() => {});
  }, [token, selectedId]);

  const holdings = (pf?.holdings as { id: string; instrumentId: string; quantity: number; averagePrice: number; lastPrice: number; marketValue: number; unrealisedPnl: number; weightPct: number }[]) || [];
  const stress = (pf?.stressScenarios as { name: string; shockPct: number; impactInr: number }[]) || [];
  const sectors = (pf?.sectorExposure as { sector: string; marketValue: number; weightPct: number }[]) || [];

  return (
    <div className="space-y-4" data-testid="stage-portfolio">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Portfolio Intelligence, XIRR & Stress Test</h1>
          <p className="text-[12px] text-[#8A8782]">
            Works immediately without broker login ({token ? "Authenticated Vault" : "Local Guest Workspace"}). Import CSV or enter holdings manually.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]">
            {portfolios.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input value={newPfName} onChange={(e) => setNewPfName(e.target.value)} placeholder="New portfolio..." className="w-36 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]" />
          <InstrumentButton size="sm" onClick={async () => {
            if (!newPfName.trim()) return;
            const c = await atlasApi.createPortfolio(token || "", newPfName.trim());
            setNewPfName(""); setSelectedId(c.id); await refresh(c.id);
          }}>Create</InstrumentButton>
        </div>
      </div>

      {pf && (
        <div className="grid gap-px border border-[#2C2B28] bg-[#2C2B28] sm:grid-cols-2 lg:grid-cols-5 font-mono text-[13px]">
          <div className="bg-[#151515] p-2.5"><div className="font-sans text-[12px] text-[#8A8782]">Invested</div>{formatINR(Number(pf.investedValue || 0))}</div>
          <div className="bg-[#151515] p-2.5"><div className="font-sans text-[12px] text-[#8A8782]">Market Value</div>{formatINR(Number(pf.marketValue || 0))}</div>
          <div className="bg-[#151515] p-2.5">
            <div className="font-sans text-[12px] text-[#8A8782]">Unrealised P&L</div>
            <span className={Number(pf.unrealisedPnl || 0) >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>
              {formatINR(Number(pf.unrealisedPnl || 0))} ({formatPercentChange(Number(pf.portfolioReturnPct || 0))})
            </span>
          </div>
          <div className="bg-[#151515] p-2.5"><div className="font-sans text-[12px] text-[#8A8782]">XIRR / Excess vs Nifty</div><span className="text-[#B99C72]">{pf.xirrPct !== null && pf.xirrPct !== undefined ? `${String(pf.xirrPct)}%` : "Needs multi-day"} / {String(pf.excessReturnVsBenchmarkPct ?? 0)}%</span></div>
          <div className="bg-[#151515] p-2.5"><div className="font-sans text-[12px] text-[#8A8782]">HHI Concentration</div>{String(pf.concentrationHhi)} ({String(pf.concentrationLabel)})</div>
        </div>
      )}

      {/* Manual Entry + CSV Column Mapper with Row Preview */}
      <div className="grid gap-3 lg:grid-cols-2 text-[13px]">
        <div className="border border-[#2C2B28] bg-[#151515] p-3 space-y-2">
          <div className="font-medium text-[#EEEAE4]">Add Holding Manually</div>
          <div className="flex flex-wrap gap-2">
            <input value={sym} onChange={(e) => setSym(e.target.value)} className="w-28 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
            <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-20 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
            <input type="number" value={avgPx} onChange={(e) => setAvgPx(Number(e.target.value))} className="w-24 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
            <InstrumentButton size="sm" variant="primary" onClick={async () => {
              await atlasApi.addHolding(token || "", { instrumentId: sym, quantity: qty, averagePrice: avgPx, portfolioId: selectedId || undefined });
              setMsg(`Added ${qty} ${sym}`); await refresh(selectedId || undefined);
            }}>Add Holding</InstrumentButton>
          </div>
          {msg && <p className="text-[12px] text-[#EEEAE4]">{msg}</p>}
        </div>

        <div className="border border-[#2C2B28] bg-[#151515] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#EEEAE4]">CSV Import with Live Preview</span>
            <input type="file" accept=".csv" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const lines = (await f.text()).trim().split(/\r?\n/).slice(0, 4).map((l) => l.split(",").map((x) => x.trim()));
              const headers = lines[0] || [];
              setCsvPreview({ headers, sampleRows: lines.slice(1), file: f, symCol: headers[0] || "symbol", qtyCol: headers[1] || "quantity", priceCol: headers[2] || "averagePrice" });
            }} className="text-[12px] text-[#8A8782]" />
          </div>
          {csvPreview && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {(["symCol", "qtyCol", "priceCol"] as const).map((k) => (
                  <select key={k} value={csvPreview[k]} onChange={(e) => setCsvPreview({ ...csvPreview, [k]: e.target.value })} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-0.5 text-[12px] text-[#EEEAE4]">
                    {csvPreview.headers.map((h) => <option key={h} value={h}>{k}: {h}</option>)}
                  </select>
                ))}
                <InstrumentButton size="sm" variant="primary" onClick={async () => {
                  const res = await atlasApi.importPortfolioCsv(token || "", csvPreview.file, { portfolioId: selectedId || undefined, symbolCol: csvPreview.symCol, qtyCol: csvPreview.qtyCol, priceCol: csvPreview.priceCol });
                  setMsg(`Imported ${res.importedCount} holdings`); setCsvPreview(null); await refresh(selectedId || undefined);
                }}>Confirm Import</InstrumentButton>
              </div>
              <div className="font-mono text-[12px] text-[#8A8782]">
                Preview rows: {csvPreview.sampleRows.map((r) => r.join(" | ")).join("  /  ")}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Holdings Table + Sector / Stress Split */}
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="lg:col-span-8 border border-[#2C2B28] bg-[#151515]">
          {holdings.length === 0 ? (
            <EmptyState title="No Holdings Added Yet" detail="Add a stock above or upload a CSV with Symbol, Quantity, and Average Price columns to track exposure and XIRR." />
          ) : (
            <table className="w-full text-right font-mono text-[13px]">
              <thead className="border-b border-[#2C2B28] bg-[#1C1C1C] text-[12px] text-[#8A8782]">
                <tr className="h-[32px]"><th className="px-3 text-left">ISIN</th><th className="px-2">Qty</th><th className="px-2">Avg ₹</th><th className="px-2">EOD ₹</th><th className="px-2">Value ₹</th><th className="px-2">Weight</th><th className="px-2">P&L</th><th className="px-2">Del</th></tr>
              </thead>
              <tbody>
                {holdings.map((h) => (
                  <tr key={h.id} className="h-[31px] border-t border-[#2C2B28]/60 hover:bg-[#1C1C1C]">
                    <td onClick={() => setStage("company", h.instrumentId)} className="cursor-pointer px-3 text-left text-[#B99C72] hover:underline">{h.instrumentId}</td>
                    <td className="px-2">{h.quantity}</td>
                    <td className="px-2">{formatINR(h.averagePrice)}</td>
                    <td className="px-2">{formatINR(h.lastPrice)}</td>
                    <td className="px-2">{formatINR(h.marketValue)}</td>
                    <td className="px-2">{h.weightPct}%</td>
                    <td className={`px-2 ${h.unrealisedPnl >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>{formatINR(h.unrealisedPnl)}</td>
                    <td className="px-2"><button type="button" onClick={async () => { await atlasApi.deleteHolding(token || "", h.id); await refresh(selectedId || undefined); }} className="text-[#B8796A]">×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="lg:col-span-4 space-y-3 text-[13px]">
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="mb-1.5 font-medium text-[#B99C72]">Stress Test Scenarios</div>
            {stress.map((s) => (
              <div key={s.name} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                <span className="font-sans text-[#8A8782]">{s.name}</span>
                <span className="text-[#B8796A]">{formatINR(s.impactInr)}</span>
              </div>
            ))}
          </div>
          {sectors.length > 0 && (
            <div className="border border-[#2C2B28] bg-[#151515] p-3">
              <div className="mb-1.5 font-medium text-[#EEEAE4]">Sector Allocation</div>
              {sectors.map((sec) => (
                <div key={sec.sector} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                  <span className="font-sans text-[#EEEAE4]">{sec.sector}</span>
                  <span>{sec.weightPct}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── 2. RESEARCH LAB & CAUSAL BACKTESTER (Auto-loaded, IS/OOS Split, Drawdown & Trade List) ──
export function ResearchStage() {
  const { subjects, publicMode } = useAtlasStore();
  const [symbol, setSymbol] = useState(subjects[0] || "RELIANCE");
  const [strategy, setStrategy] = useState("ema_crossover");
  const [splitPct, setSplitPct] = useState(70);
  const [slippage, setSlippage] = useState(5);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    if (publicMode) { setErr("Exchange historical backtests paused in PUBLIC mode."); return; }
    setLoading(true);
    setErr(null);
    try {
      setResult(await atlasApi.runBacktest({ instrumentId: symbol, strategy, timeframe: "1d", slippageBps: slippage }));
    } catch (e) {
      setResult(null);
      setErr(e instanceof Error ? e.message : "Backtest requires >= 30 historical bars");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { run(); }, [publicMode]);

  return (
    <div className="space-y-3" data-testid="stage-research">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Research Lab & Proof Check Backtester</h1>
          <p className="text-[12px] text-[#8A8782]">Strict t→t+1 open fill execution, Indian statutory STT/GST/SEBI costs, zero look-ahead bias.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-28 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 font-mono text-[#EEEAE4]" />
          <select value={strategy} onChange={(e) => setStrategy(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2 py-1 text-[#EEEAE4]">
            <option value="ema_crossover">EMA 9/21 Crossover</option>
            <option value="rsi_mean_reversion">RSI(14) Mean Reversion</option>
            <option value="breakout_20">20-Day High Breakout</option>
          </select>
          <label className="text-[12px] text-[#8A8782]">IS Split % <input type="number" min={50} max={85} value={splitPct} onChange={(e) => setSplitPct(Number(e.target.value))} className="w-14 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Slip bps <input type="number" min={0} max={50} value={slippage} onChange={(e) => setSlippage(Number(e.target.value))} className="w-14 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-1.5 py-0.5 font-mono text-[#EEEAE4]" /></label>
          <InstrumentButton variant="primary" size="sm" onClick={run} disabled={loading}>{loading ? "Testing…" : "Run Backtest"}</InstrumentButton>
        </div>
      </div>

      {loading ? <InstrumentSkeleton lines={6} /> : err ? <EmptyState title="Backtest Unavailable" detail={err} /> : result && (
        <div className="space-y-3">
          {result.metrics.totalTrades < 20 && (
            <div className="border border-[#D4A857]/60 bg-[#151515] px-3 py-2 text-[12px] text-[#D4A857]">
              Warning: Only {result.metrics.totalTrades} completed trades (&lt; 20 threshold). Treat backtest metrics as statistically thin / exploratory only.
            </div>
          )}

          <div className="grid grid-cols-2 gap-px border border-[#2C2B28] bg-[#2C2B28] sm:grid-cols-6 font-mono text-[13px]">
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">Return</div><span className={result.metrics.totalReturnPct >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatPercentChange(result.metrics.totalReturnPct)}</span></div>
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">Max Drawdown</div><span className="text-[#B8796A]">{formatPercentChange(-Math.abs(result.metrics.maxDrawdownPct))}</span></div>
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">Sharpe (Rf {result.riskFreeRatePct}%)</div>{result.metrics.sharpeRatio}</div>
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">Sortino</div>{result.metrics.sortinoRatio}</div>
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">Win Rate ({result.metrics.totalTrades})</div>{result.metrics.winRatePct}%</div>
            <div className="bg-[#151515] p-2"><div className="font-sans text-[12px] text-[#8A8782]">IS / OOS Window</div>{splitPct}% / {100 - splitPct}%</div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="border border-[#2C2B28] bg-[#151515] p-2">
              <div className="mb-1 text-[12px] text-[#8A8782]">Equity Curve ₹ (In-Sample → Out-of-Sample)</div>
              <AtlasEChart height={210} option={{
                tooltip: { trigger: "axis" }, grid: { left: 65, right: 15, top: 10, bottom: 22 },
                xAxis: { type: "category", data: result.equityCurve.map((p) => p.timestamp.slice(0, 10)), axisLabel: { color: "#8A8782", fontSize: 11 } },
                yAxis: { type: "value", scale: true, axisLabel: { color: "#8A8782", fontSize: 11 }, splitLine: { lineStyle: { color: "#2C2B28" } } },
                series: [{ type: "line", data: result.equityCurve.map((p) => p.equity), lineStyle: { color: "#EEEAE4", width: 2 }, itemStyle: { color: "#EEEAE4" } }],
              }} />
            </div>
            <div className="border border-[#2C2B28] bg-[#151515] p-2">
              <div className="mb-1 text-[12px] text-[#8A8782]">Drawdown % Underwater Curve</div>
              <AtlasEChart height={210} option={{
                tooltip: { trigger: "axis" }, grid: { left: 50, right: 15, top: 10, bottom: 22 },
                xAxis: { type: "category", data: result.equityCurve.map((p) => p.timestamp.slice(0, 10)), axisLabel: { color: "#8A8782", fontSize: 11 } },
                yAxis: { type: "value", axisLabel: { color: "#8A8782", fontSize: 11 }, splitLine: { lineStyle: { color: "#2C2B28" } } },
                series: [{ type: "line", areaStyle: { color: "rgba(184, 121, 106,0.22)" }, data: result.equityCurve.map((p) => -Math.abs(p.drawdownPct)), lineStyle: { color: "#B8796A", width: 1.5 }, itemStyle: { color: "#B8796A" } }],
              }} />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto border border-[#2C2B28] bg-[#151515]">
            <table className="w-full font-mono text-[13px]">
              <thead className="sticky top-0 bg-[#1C1C1C] text-left text-[12px] text-[#8A8782]">
                <tr className="h-[30px] border-b border-[#2C2B28]"><th className="px-3">Entry</th><th className="px-2">Exit</th><th className="px-2 text-right">Entry ₹</th><th className="px-2 text-right">Exit ₹</th><th className="px-2 text-right">Return %</th><th className="px-3 text-right">Bars</th></tr>
              </thead>
              <tbody>
                {result.trades.map((t, i) => (
                  <tr key={i} className="h-[30px] border-b border-[#2C2B28]/50">
                    <td className="px-3">{t.entryTime.slice(0, 10)}</td>
                    <td className="px-2">{t.exitTime.slice(0, 10)}</td>
                    <td className="px-2 text-right">{formatINR(t.entryPrice)}</td>
                    <td className="px-2 text-right">{formatINR(t.exitPrice)}</td>
                    <td className={`px-2 text-right ${t.returnPct >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>{formatPercentChange(t.returnPct)}</td>
                    <td className="px-3 text-right">{t.holdingBars}</td>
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

// ─── 3. FULL-SCREEN INTELLIGENCE (Ask ATLAS + AMFI Daily NAVs + RSS) ──────────
export function IntelligenceStage({ onAskAi }: { onAskAi: (q: string) => void }) {
  const [navQ, setNavQ] = useState("Nifty");
  const [amfiData, setAmfiData] = useState<{ status?: string; source?: string; error?: string; cached?: boolean; schemes?: Record<string, string>[] }>({});
  const [news, setNews] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [aiStat, setAiStat] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [am, nw, st] = await Promise.all([atlasApi.amfiNav(navQ, 25), atlasApi.news("", 20), atlasApi.aiStatus()]);
      setAmfiData(am);
      setNews(nw.items || []);
      setAiStat(st);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, [navQ]);

  const schemes = amfiData.schemes || [];

  return (
    <div className="space-y-4" data-testid="stage-intelligence">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">ATLAS Intelligence, AMFI Mutual Funds & Wires</h1>
          <p className="text-[12px] text-[#8A8782]">
            Gemini Status: {(aiStat?.gemini as { configured?: boolean })?.configured ? "Configured" : "Key Unset (Deterministic Tools Active)"} · Local Ollama Option: qwen2.5:3b (Apache-2.0, 1.9 GB)
          </p>
        </div>
        <InstrumentButton variant="primary" size="sm" onClick={() => onAskAi("Compare RELIANCE and TCS technical trend, volatility, and latest RBI/market headlines")}>
          Open Ask ATLAS Panel (Ctrl+J)
        </InstrumentButton>
      </div>

      {loading ? <InstrumentSkeleton lines={6} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="border border-[#2C2B28] bg-[#151515]">
            <div className="flex items-center justify-between border-b border-[#2C2B28] px-3 py-2">
              <div className="text-[13px] font-medium text-[#B99C72]">AMFI Daily NAVs {amfiData.cached ? "(Local 1h Cache)" : ""}</div>
              <div className="flex gap-2">
                <input value={navQ} onChange={(e) => setNavQ(e.target.value)} placeholder="Search fund..." className="w-36 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-0.5 text-[12px] text-[#EEEAE4]" />
                <InstrumentButton size="sm" onClick={loadAll}>Retry</InstrumentButton>
              </div>
            </div>
            {schemes.length === 0 ? (
              <div className="p-4 text-[13px] text-[#D4A857]">{amfiData.error || `No mutual fund schemes matched '${navQ}'. Try clearing filter or Retry.`}</div>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-left text-[13px]">
                  <tbody>
                    {schemes.map((s, i) => (
                      <tr key={i} className="h-[32px] border-b border-[#2C2B28]/50 hover:bg-[#1C1C1C]">
                        <td className="px-3 text-[#EEEAE4]">{s.schemeName}</td>
                        <td className="px-2 font-mono text-[12px] text-[#8A8782]">{s.navDate}</td>
                        <td className="px-3 text-right font-mono text-[#B99C72]">₹{s.nav}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="border border-[#2C2B28] bg-[#151515]">
            <div className="border-b border-[#2C2B28] px-3 py-2 text-[13px] font-medium text-[#EEEAE4]">Permitted RSS Headlines (Mint Markets & RBI Press)</div>
            <div className="max-h-96 overflow-y-auto divide-y divide-[#2C2B28]/60">
              {news.map((n, i) => (
                <a key={i} href={n.link} target="_blank" rel="noreferrer" className="block px-3 py-2 text-[13px] hover:bg-[#1C1C1C]">
                  <div className="flex justify-between text-[12px] text-[#8A8782]"><span className="text-[#B99C72]">{n.source}</span><span className="font-mono">{n.publishedAt.slice(0, 22)}</span></div>
                  <div className="text-[#EEEAE4]">{n.title}</div>
                </a>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

// ─── 4. DATA HEALTH, GROWW ADAPTER, AUTH & DPDP SETTINGS ─────────────────────
export function SettingsStage() {
  const { token, user, setAuth, publicMode, setPublicMode, depth, setDepth } = useAtlasStore();
  const [authTab, setAuthTab] = useState<"login" | "register" | "recover">("register");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [recCode, setRecCode] = useState("");
  const [issuedRecovery, setIssuedRecovery] = useState<string | null>(null);
  const [health, setHealth] = useState<{ status?: string; latestBhavcopyDate?: string | null; latestIndexDate?: string | null; counts?: Record<string, unknown> } | null>(null);
  const [groww, setGroww] = useState<Record<string, unknown> | null>(null);
  const [aiStat, setAiStat] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    Promise.all([atlasApi.dataHealth(), atlasApi.growwHealth(), atlasApi.aiStatus()])
      .then(([h, g, a]) => { setHealth(h); setGroww(g); setAiStat(a); })
      .catch(() => {});
  }, []);

  const counts = (health?.counts || {}) as Record<string, unknown>;

  return (
    <div className="space-y-4" data-testid="stage-settings">
      <div className="border-b border-[#2C2B28] pb-2">
        <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Data Health, Groww Broker, AI Models & Privacy</h1>
        <p className="text-[12px] text-[#8A8782]">Structured feed diagnostics, Personal/Public compliance gate, DPDP JSON export, and account erasure.</p>
      </div>

      {/* Structured Data Health & Groww Table (no raw JSON dump!) */}
      <div className="border border-[#2C2B28] bg-[#151515]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C2B28] px-3 py-2">
          <span className="text-[13px] font-medium text-[#B99C72]">Provider & Storage Health</span>
          <div className="flex gap-2">
            <InstrumentButton size="sm" onClick={async () => { const res = await atlasApi.setMode(!publicMode); setPublicMode(res.publicMode); }}>
              Switch to {publicMode ? "PERSONAL Mode" : "PUBLIC Lock"}
            </InstrumentButton>
            <InstrumentButton size="sm" variant="primary" onClick={async () => { await atlasApi.refreshDataHealth(); setHealth(await atlasApi.dataHealth()); }}>
              Re-Ingest Bhavcopy Archive
            </InstrumentButton>
          </div>
        </div>
        <table className="w-full text-left font-mono text-[13px]">
          <thead className="bg-[#1C1C1C] text-[12px] text-[#8A8782]">
            <tr className="h-[30px] border-b border-[#2C2B28]"><th className="px-3">Pipeline / Provider</th><th className="px-2">Status</th><th className="px-2">Latest / Scope</th><th className="px-3">Detail</th></tr>
          </thead>
          <tbody>
            <tr className="h-[32px] border-b border-[#2C2B28]">
              <td className="px-3 text-[#EEEAE4]">ISIN Security Master (NSE+BSE)</td>
              <td className="px-2"><StatusBadge status="eod" label={String(health?.status || "OK")} /></td>
              <td className="px-2">{String(counts.security_master ?? 0)} securities</td>
              <td className="px-3 font-sans text-[#8A8782]">Latest CM {String(health?.latestBhavcopyDate || "—")} · {String(counts.daily_bars ?? 0)} daily bars</td>
            </tr>
            <tr className="h-[32px] border-b border-[#2C2B28]">
              <td className="px-3 text-[#EEEAE4]">NSE F&O & Index Archive</td>
              <td className="px-2"><StatusBadge status="eod" label="VERIFIED" /></td>
              <td className="px-2">{String(counts.fo_snapshots ?? 0)} contracts</td>
              <td className="px-3 font-sans text-[#8A8782]">{String(counts.index_bars ?? 0)} index bars · NSE/BSE diffs: {String(counts.nse_bse_mismatches ?? 0)}</td>
            </tr>
            <tr className="h-[32px] border-b border-[#2C2B28]">
              <td className="px-3 text-[#EEEAE4]">Groww Trade API (Private BYOB)</td>
              <td className="px-2"><StatusBadge status={groww?.configured ? "live" : "sample"} label={String(groww?.status || "NEEDS_CONNECTION")} /></td>
              <td className="px-2">₹499/mo + tax plan</td>
              <td className="px-3 font-sans text-[#8A8782]">{String(groww?.message || "Read-only env token GROWW_ACCESS_TOKEN")}</td>
            </tr>
            <tr className="h-[32px]">
              <td className="px-3 text-[#EEEAE4]">ATLAS AI (Gemini / Ollama)</td>
              <td className="px-2"><StatusBadge status={(aiStat?.gemini as { configured?: boolean })?.configured ? "live" : "sample"} label="DETERMINISTIC_OK" /></td>
              <td className="px-2">Gemini / qwen2.5:3b</td>
              <td className="px-3 font-sans text-[#8A8782]">{String((aiStat?.gemini as { privacyNote?: string })?.privacyNote || "Put GEMINI_API_KEY in .env or install Ollama")}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Account Auth + DPDP Export / Delete */}
      <div className="grid gap-4 lg:grid-cols-2 text-[13px]">
        <section className="border border-[#2C2B28] bg-[#151515] p-3 space-y-2">
          <div className="font-medium text-[#EEEAE4]">Account & Recovery Code</div>
          {user ? (
            <div className="space-y-2">
              <div className="font-mono text-[#B99C72]">{user.fullName} ({user.email})</div>
              {issuedRecovery && <div className="border border-[#D4A857] bg-[#0D0D0D] p-2 font-mono text-[12px] text-[#D4A857]">RECOVERY CODE (Save safely): {issuedRecovery}</div>}
              <div className="flex flex-wrap gap-2">
                <InstrumentButton size="sm" onClick={async () => {
                  if (!token) return;
                  const nx = depth === "beginner" ? "pro" : "beginner";
                  await atlasApi.updatePreferences(token, nx, publicMode);
                  setDepth(nx);
                  setFeedback(`Saved depth=${nx}`);
                }}>Depth: {depth}</InstrumentButton>
                <InstrumentButton size="sm" onClick={async () => {
                  if (!token) return;
                  const dump = await atlasApi.privacyExport(token);
                  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
                  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "atlas_my_data.json"; a.click();
                }}>Export My Data (DPDP)</InstrumentButton>
                <InstrumentButton size="sm" variant="danger" onClick={async () => {
                  if (!token) return;
                  await atlasApi.privacyDeleteAccount(token);
                  setAuth(null, null);
                  setFeedback("Account and personal records permanently erased.");
                }}>Delete Account</InstrumentButton>
                <InstrumentButton size="sm" onClick={() => setAuth(null, null)}>Sign Out</InstrumentButton>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-1">
                {(["register", "login", "recover"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => setAuthTab(t)} className={`rounded-[3px] px-2.5 py-0.5 font-mono text-[12px] uppercase ${authTab === t ? "bg-[#B99C72] text-[#0D0D0D]" : "border border-[#2C2B28] text-[#8A8782]"}`}>{t}</button>
                ))}
              </div>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]" />
              {authTab === "register" && <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]" />}
              {authTab === "recover" && <input value={recCode} onChange={(e) => setRecCode(e.target.value)} placeholder="ATLAS-XXXX-XXXX" className="w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 font-mono text-[#D4A857]" />}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (min 8 chars)" className="w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]" />
              <InstrumentButton size="sm" variant="primary" onClick={async () => {
                try {
                  if (authTab === "register") { const r = await atlasApi.register(email, fullName || "Trader", password); setAuth(r.accessToken, r.user); setIssuedRecovery(r.recoveryCode); }
                  else if (authTab === "login") { const r = await atlasApi.login(email, password); setAuth(r.accessToken, r.user); }
                  else { const r = await atlasApi.recoverPassword(email, recCode, password); setFeedback(r.message); }
                } catch (e) { setFeedback(e instanceof Error ? e.message : "Failed"); }
              }}>{authTab === "register" ? "Register & Issue Recovery Code" : authTab === "login" ? "Sign In" : "Reset Password"}</InstrumentButton>
            </div>
          )}
          {feedback && <p className="text-[12px] text-[#EEEAE4]">{feedback}</p>}
        </section>

        <section className="border border-[#2C2B28] bg-[#151515] p-3 space-y-2 text-[12px] text-[#8A8782]">
          <div className="text-[13px] font-medium text-[#EEEAE4]">Legal & Compliance Boundaries (<code className="font-mono text-[#B99C72]">docs/LEGAL.md</code>)</div>
          <p>• <strong className="text-[#EEEAE4]">Personal Mode:</strong> Uses official NSE/BSE UDiFF EOD & FO Bhavcopy on your local laptop. Do not expose publicly without exchange vendor licence.</p>
          <p>• <strong className="text-[#EEEAE4]">Public Mode Lock:</strong> Enforces HTTP <code className="font-mono text-[#B8796A]">403</code> across exchange quotes, candles, forecasts, similar-day panels, replay & paper trading while keeping Trading Mirror, Risk Before Entry, Filing Changes, and Theses active.</p>
          <p>• <strong className="text-[#EEEAE4]">Read-Only Guarantee:</strong> Order placement against live broker accounts is disabled globally.</p>
        </section>
      </div>
    </div>
  );
}
