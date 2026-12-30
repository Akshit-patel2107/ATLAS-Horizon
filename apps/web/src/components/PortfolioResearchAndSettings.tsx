"use client";

import React, { useEffect, useState } from "react";
import type { BacktestResult } from "@atlas/contracts";
import { AtlasEChart } from "@atlas/charts";
import { EmptyState, InstrumentButton, InstrumentSkeleton, StatusBadge } from "@atlas/ui";
import { formatInr, formatPercent } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

export function PortfolioStage() {
  const { token, setStage } = useAtlasStore();
  const [portfolios, setPortfolios] = useState<{ id: string; name: string; cashInr: number }[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [newPfName, setNewPfName] = useState("");
  const [pf, setPf] = useState<Record<string, unknown> | null>(null);
  const [sym, setSym] = useState("RELIANCE");
  const [qty, setQty] = useState(10);
  const [avgPx, setAvgPx] = useState(1450);
  const [csvCols, setCsvCols] = useState<{ headers: string[]; file: File | null; symCol: string; qtyCol: string; priceCol: string }>({
    headers: [],
    file: null,
    symCol: "symbol",
    qtyCol: "quantity",
    priceCol: "averagePrice",
  });
  const [msg, setMsg] = useState("");

  const refresh = async (pid?: string) => {
    if (!token) return;
    const [pfs, summary] = await Promise.all([atlasApi.portfolios(token), atlasApi.portfolio(token, pid)]);
    setPortfolios(pfs);
    setPf(summary);
    if (!pid && pfs[0]) setSelectedId(pfs[0].id);
  };

  useEffect(() => {
    refresh(selectedId || undefined).catch(() => {});
  }, [token, selectedId]);

  if (!token) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="Sign In Required for Personal Portfolio Isolation"
          detail="Holdings, CSV imports, and XIRR analytics are strictly isolated per user account and encrypted on the server."
        />
        <InstrumentButton onClick={() => setStage("settings", undefined, "Sign In & Settings")}>
          Open Sign In & Recovery
        </InstrumentButton>
      </div>
    );
  }

  const holdings = (pf?.holdings as { id: string; instrumentId: string; quantity: number; averagePrice: number; lastPrice: number; marketValue: number; unrealisedPnl: number; weightPct: number }[]) || [];

  return (
    <div className="space-y-5" data-testid="stage-portfolio">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Portfolio Intelligence & XIRR</h1>
          <p className="text-xs text-[#9A9FAE]">Per-user isolated holdings, sector exposure, HHI concentration, and cashflow XIRR.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 text-[#F2EFE8]"
          >
            {portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            value={newPfName}
            onChange={(e) => setNewPfName(e.target.value)}
            placeholder="New portfolio name"
            className="rounded-[6px] border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 text-[#F2EFE8]"
          />
          <InstrumentButton
            variant="secondary"
            onClick={async () => {
              if (!newPfName.trim()) return;
              const created = await atlasApi.createPortfolio(token, newPfName.trim());
              setNewPfName("");
              setSelectedId(created.id);
              await refresh(created.id);
            }}
          >
            Create Portfolio
          </InstrumentButton>
        </div>
      </div>

      {pf && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-3">
            <div className="text-[#9A9FAE]">Invested</div>
            <div className="mt-1 font-mono text-base text-[#F2EFE8]">{formatInr(Number(pf.investedValue || 0))}</div>
          </div>
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-3">
            <div className="text-[#9A9FAE]">Market Value</div>
            <div className="mt-1 font-mono text-base text-[#F2EFE8]">{formatInr(Number(pf.marketValue || 0))}</div>
          </div>
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-3">
            <div className="text-[#9A9FAE]">Unrealised P&L</div>
            <div className={`mt-1 font-mono text-base ${Number(pf.unrealisedPnl || 0) >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
              {formatInr(Number(pf.unrealisedPnl || 0))} ({formatPercent(Number(pf.portfolioReturnPct || 0))})
            </div>
          </div>
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-3">
            <div className="text-[#9A9FAE]">Annualised XIRR</div>
            <div className="mt-1 font-mono text-base text-[#D8B878]">
              {pf.xirrPct !== null && pf.xirrPct !== undefined ? formatPercent(Number(pf.xirrPct)) : "Needs multi-day cashflows"}
            </div>
          </div>
          <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-3">
            <div className="text-[#9A9FAE]">HHI Concentration</div>
            <div className="mt-1 font-mono text-base text-[#F2EFE8]">
              {String(pf.concentrationHhi)} ({String(pf.concentrationLabel)})
            </div>
          </div>
        </div>
      )}

      {/* Manual add + CSV Column Mapper */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 text-xs space-y-3">
          <h2 className="font-medium text-[#F2EFE8]">Add Security Holding</h2>
          <div className="flex flex-wrap gap-2">
            <input value={sym} onChange={(e) => setSym(e.target.value)} placeholder="Symbol / ISIN" className="w-32 rounded border border-[#252A38] bg-[#07080D] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
            <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="Qty" className="w-24 rounded border border-[#252A38] bg-[#07080D] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
            <input type="number" value={avgPx} onChange={(e) => setAvgPx(Number(e.target.value))} placeholder="Avg Cost ₹" className="w-28 rounded border border-[#252A38] bg-[#07080D] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
            <InstrumentButton
              onClick={async () => {
                await atlasApi.addHolding(token, { instrumentId: sym, quantity: qty, averagePrice: avgPx, portfolioId: selectedId || undefined });
                setMsg(`Added ${qty} ${sym}`);
                await refresh(selectedId || undefined);
              }}
            >
              Add Holding
            </InstrumentButton>
          </div>
          {msg && <p className="text-[#8FB4FF]">{msg}</p>}
        </div>

        <div className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 text-xs space-y-3">
          <h2 className="font-medium text-[#F2EFE8]">CSV Import with Column Mapper</h2>
          <input
            type="file"
            accept=".csv"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const firstLine = (await f.text()).split(/\r?\n/)[0] || "";
              const headers = firstLine.split(",").map((h) => h.trim()).filter(Boolean);
              setCsvCols({
                file: f,
                headers,
                symCol: headers[0] || "symbol",
                qtyCol: headers[1] || "quantity",
                priceCol: headers[2] || "averagePrice",
              });
            }}
            className="text-xs text-[#9A9FAE]"
          />
          {csvCols.file && (
            <div className="flex flex-wrap items-center gap-2">
              {(["symCol", "qtyCol", "priceCol"] as const).map((field) => (
                <select
                  key={field}
                  value={csvCols[field]}
                  onChange={(e) => setCsvCols((prev) => ({ ...prev, [field]: e.target.value }))}
                  className="rounded border border-[#252A38] bg-[#07080D] px-2 py-1 text-[11px] text-[#F2EFE8]"
                >
                  {csvCols.headers.map((h) => (
                    <option key={h} value={h}>
                      {field}: {h}
                    </option>
                  ))}
                </select>
              ))}
              <InstrumentButton
                onClick={async () => {
                  if (!csvCols.file) return;
                  const res = await atlasApi.importPortfolioCsv(token, csvCols.file, {
                    portfolioId: selectedId || undefined,
                    symbolCol: csvCols.symCol,
                    qtyCol: csvCols.qtyCol,
                    priceCol: csvCols.priceCol,
                  });
                  setMsg(`Imported ${res.importedCount} holdings from CSV.`);
                  await refresh(selectedId || undefined);
                }}
              >
                Import Mapped CSV
              </InstrumentButton>
            </div>
          )}
        </div>
      </div>

      {holdings.length > 0 && (
        <div className="overflow-x-auto rounded-[8px] border border-[#252A38] bg-[#11131B]">
          <table className="w-full text-right font-mono text-xs">
            <thead className="border-b border-[#252A38] bg-[#171A24] text-[10px] uppercase text-[#9A9FAE]">
              <tr>
                <th className="p-2.5 text-left">ISIN</th>
                <th className="p-2.5">Qty</th>
                <th className="p-2.5">Avg Cost</th>
                <th className="p-2.5">Last EOD</th>
                <th className="p-2.5">Market Val</th>
                <th className="p-2.5">Unrealised</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.id} className="border-t border-[#252A38]/50">
                  <td className="p-2.5 text-left text-[#D8B878]">{h.instrumentId}</td>
                  <td className="p-2.5">{h.quantity}</td>
                  <td className="p-2.5">{formatInr(h.averagePrice)}</td>
                  <td className="p-2.5">{formatInr(h.lastPrice)}</td>
                  <td className="p-2.5">{formatInr(h.marketValue)}</td>
                  <td className={`p-2.5 ${h.unrealisedPnl >= 0 ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>
                    {formatInr(h.unrealisedPnl)}
                  </td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await atlasApi.deleteHolding(token, h.id);
                        await refresh(selectedId || undefined);
                      }}
                      className="text-[#E8786B] hover:underline"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ResearchStage() {
  const [symbol, setSymbol] = useState("RELIANCE");
  const [strategy, setStrategy] = useState("ema_crossover");
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setErr(null);
    try {
      const res = await atlasApi.runBacktest({ instrumentId: symbol, strategy, timeframe: "1d" });
      setResult(res);
    } catch (e) {
      setResult(null);
      setErr(e instanceof Error ? e.message : "Backtest requires >= 30 historical bars");
    }
  };

  return (
    <div className="space-y-4" data-testid="stage-research">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Causal Research & Backtesting</h1>
          <p className="text-xs text-[#9A9FAE]">Zero look-ahead execution model with Indian statutory STT + exchange + SEBI cost assumptions.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-32 rounded border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
          <select value={strategy} onChange={(e) => setStrategy(e.target.value)} className="rounded border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 text-[#F2EFE8]">
            <option value="ema_crossover">EMA Crossover (9/21)</option>
            <option value="rsi_mean_reversion">RSI Mean Reversion</option>
            <option value="breakout_20">20-Session Breakout</option>
          </select>
          <InstrumentButton onClick={run}>Run Causal Backtest</InstrumentButton>
        </div>
      </div>

      {err && <EmptyState title="Insufficient Real History for Backtest Window" detail={err} />}
      {result && (
        <div className="space-y-4 rounded-[8px] border border-[#252A38] bg-[#11131B] p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
            <div className="rounded bg-[#07080D] p-2.5">
              <div className="text-[#9A9FAE]">Total Return</div>
              <div className={result.metrics.totalReturnPct >= 0 ? "text-base text-[#8FB4FF]" : "text-base text-[#E8786B]"}>
                {formatPercent(result.metrics.totalReturnPct)}
              </div>
            </div>
            <div className="rounded bg-[#07080D] p-2.5">
              <div className="text-[#9A9FAE]">Max Drawdown</div>
              <div className="text-base text-[#E8786B]">{formatPercent(-Math.abs(result.metrics.maxDrawdownPct))}</div>
            </div>
            <div className="rounded bg-[#07080D] p-2.5">
              <div className="text-[#9A9FAE]">Sharpe (Rf {result.riskFreeRatePct}%)</div>
              <div className="text-base text-[#F2EFE8]">{result.metrics.sharpeRatio}</div>
            </div>
            <div className="rounded bg-[#07080D] p-2.5">
              <div className="text-[#9A9FAE]">Win Rate ({result.metrics.totalTrades} trades)</div>
              <div className="text-base text-[#D8B878]">{result.metrics.winRatePct}%</div>
            </div>
          </div>
          <AtlasEChart
            height={260}
            option={{
              tooltip: { trigger: "axis" },
              xAxis: { type: "category", data: result.equityCurve.map((p) => p.timestamp.slice(0, 10)), axisLabel: { color: "#9A9FAE" } },
              yAxis: { type: "value", axisLabel: { color: "#9A9FAE" }, splitLine: { lineStyle: { color: "#252A38" } } },
              series: [{ type: "line", data: result.equityCurve.map((p) => p.equity), lineStyle: { color: "#8FB4FF" } }],
            }}
          />
          <p className="text-[11px] text-[#9A9FAE]">{result.executionModel} · {result.dataSource}</p>
        </div>
      )}
    </div>
  );
}

export function PaperTradingStage() {
  const { token, setStage } = useAtlasStore();
  const [symbol, setSymbol] = useState("RELIANCE");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [qty, setQty] = useState(5);
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);

  const load = async () => {
    if (!token) return;
    setOrders(await atlasApi.paperOrders(token));
  };

  useEffect(() => {
    load().catch(() => {});
  }, [token]);

  if (!token) {
    return (
      <div className="space-y-4">
        <EmptyState title="Sign In for SIMULATED Paper Trading" detail="Simulated orders are isolated per authenticated account and explicitly badged SIMULATED." />
        <InstrumentButton onClick={() => setStage("settings", undefined, "Settings")}>Sign In</InstrumentButton>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="stage-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Paper Trading Desk</h1>
            <StatusBadge status="SIMULATED" label="SIMULATED ONLY — NOT EXCHANGE EXECUTION" />
          </div>
          <p className="text-xs text-[#9A9FAE]">Practice order lifecycle using latest verified EOD fills. Live order placement is disabled.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-28 rounded border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
          <select value={side} onChange={(e) => setSide(e.target.value as "BUY" | "SELL")} className="rounded border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 text-[#F2EFE8]">
            <option value="BUY">BUY (SIM)</option>
            <option value="SELL">SELL (SIM)</option>
          </select>
          <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-20 rounded border border-[#252A38] bg-[#11131B] px-2.5 py-1.5 font-mono text-[#F2EFE8]" />
          <InstrumentButton
            onClick={async () => {
              await atlasApi.placePaperOrder(token, { instrumentId: symbol, side, orderType: "MARKET", quantity: qty });
              await load();
            }}
          >
            Simulate Order
          </InstrumentButton>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[8px] border border-[#252A38] bg-[#11131B]">
        <table className="w-full text-left font-mono text-xs">
          <thead className="border-b border-[#252A38] bg-[#171A24] text-[10px] uppercase text-[#9A9FAE]">
            <tr>
              <th className="p-2.5">Instrument</th>
              <th className="p-2.5">Side</th>
              <th className="p-2.5">Qty</th>
              <th className="p-2.5">Fill ₹</th>
              <th className="p-2.5">Status</th>
              <th className="p-2.5">Classification</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={String(o.id)} className="border-t border-[#252A38]/50">
                <td className="p-2.5 text-[#D8B878]">{String(o.instrumentId)}</td>
                <td className={`p-2.5 ${o.side === "BUY" ? "text-[#8FB4FF]" : "text-[#E8786B]"}`}>{String(o.side)}</td>
                <td className="p-2.5">{String(o.quantity)}</td>
                <td className="p-2.5">{formatInr(Number(o.fillPrice || 0))}</td>
                <td className="p-2.5">{String(o.status)}</td>
                <td className="p-2.5"><StatusBadge status="SIMULATED" label="SIMULATED" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function IntelligenceStage({ onAskAi }: { onAskAi: (q: string) => void }) {
  const [navQ, setNavQ] = useState("Nifty");
  const [navs, setNavs] = useState<Record<string, string>[]>([]);
  const [news, setNews] = useState<{ title: string; source: string; publishedAt: string; link: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([atlasApi.amfiNav(navQ, 20), atlasApi.news("", 15)])
      .then(([amfi, nw]) => {
        setNavs(amfi.schemes || []);
        setNews(nw.items || []);
      })
      .finally(() => setLoading(false));
  }, [navQ]);

  return (
    <div className="space-y-5" data-testid="stage-intelligence">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#252A38] pb-3">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">ATLAS Intelligence · AMFI Funds & Official RSS</h1>
          <p className="text-xs text-[#9A9FAE]">Official AMFI public NAV feed, Mint/RBI press wire, and tool-grounded AI verification.</p>
        </div>
        <InstrumentButton onClick={() => onAskAi("Compare NIFTY market breadth and latest RBI policy stance")}>
          Open ATLAS AI Drawer
        </InstrumentButton>
      </div>

      {loading ? (
        <InstrumentSkeleton lines={5} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-[#F2EFE8]">AMFI Mutual Fund NAVs</h2>
              <input
                value={navQ}
                onChange={(e) => setNavQ(e.target.value)}
                placeholder="Filter scheme..."
                className="w-40 rounded border border-[#252A38] bg-[#07080D] px-2.5 py-1 text-xs text-[#F2EFE8]"
              />
            </div>
            <div className="max-h-80 divide-y divide-[#252A38]/60 overflow-y-auto text-xs">
              {navs.map((s, i) => (
                <div key={i} className="flex items-center justify-between py-2">
                  <div>
                    <div className="text-[#F2EFE8]">{s.schemeName || s.name}</div>
                    <div className="text-[10px] text-[#9A9FAE]">Code {s.schemeCode} · {s.date}</div>
                  </div>
                  <span className="font-mono text-[#D8B878]">₹{s.nav}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 space-y-3">
            <h2 className="text-sm font-medium text-[#F2EFE8]">Financial Wire (Mint & RBI)</h2>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {news.map((n, i) => (
                <a key={i} href={n.link} target="_blank" rel="noreferrer" className="block rounded border border-[#252A38] bg-[#07080D] p-2.5 text-xs hover:border-[#D8B878]">
                  <div className="flex justify-between text-[10px] text-[#9A9FAE]">
                    <span className="text-[#D8B878]">{n.source}</span>
                    <span>{n.publishedAt}</span>
                  </div>
                  <div className="mt-1 text-[#F2EFE8]">{n.title}</div>
                </a>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function SettingsStage() {
  const { token, user, setAuth, publicMode, setPublicMode, depth, setDepth } = useAtlasStore();
  const [authTab, setAuthTab] = useState<"login" | "register" | "recover">("register");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [recCode, setRecCode] = useState("");
  const [issuedRecovery, setIssuedRecovery] = useState<string | null>(null);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    atlasApi.dataHealth().then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="space-y-6" data-testid="stage-settings">
      <div className="border-b border-[#252A38] pb-3">
        <h1 className="font-display text-2xl font-medium text-[#F2EFE8]">Account, Data Health & Disclosure Modes</h1>
        <p className="text-xs text-[#9A9FAE]">Manage private authentication, one-time recovery code, Public/Personal compliance lock, and DuckDB ingestion.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 space-y-3 text-xs">
          <h2 className="text-sm font-medium text-[#F2EFE8]">Authentication & Recovery</h2>
          {user ? (
            <div className="space-y-3">
              <div className="rounded border border-[#252A38] bg-[#07080D] p-3">
                <div className="text-[#D8B878]">{user.fullName}</div>
                <div className="text-[#9A9FAE]">{user.email}</div>
              </div>
              {issuedRecovery && (
                <div className="rounded border border-[#E6A447] bg-[#171A24] p-3 font-mono text-[#E6A447]">
                  SAVE RECOVERY CODE: {issuedRecovery} (shown once for password reset)
                </div>
              )}
              <div className="flex gap-2">
                <InstrumentButton
                  variant="secondary"
                  onClick={async () => {
                    if (!token) return;
                    const nextDepth = depth === "beginner" ? "pro" : "beginner";
                    await atlasApi.updatePreferences(token, nextDepth, publicMode);
                    setDepth(nextDepth);
                    setFeedback(`Saved depth preference: ${nextDepth}`);
                  }}
                >
                  Save Preferences ({depth})
                </InstrumentButton>
                <InstrumentButton variant="danger" onClick={() => setAuth(null, null)}>
                  Sign Out
                </InstrumentButton>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-2">
                {(["register", "login", "recover"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAuthTab(t)}
                    className={`rounded px-2.5 py-1 uppercase font-mono text-[10px] ${
                      authTab === t ? "bg-[#D8B878] text-[#07080D]" : "border border-[#252A38] text-[#9A9FAE]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full rounded border border-[#252A38] bg-[#07080D] px-3 py-2 text-[#F2EFE8]" />
              {authTab === "register" && (
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="w-full rounded border border-[#252A38] bg-[#07080D] px-3 py-2 text-[#F2EFE8]" />
              )}
              {authTab === "recover" && (
                <input value={recCode} onChange={(e) => setRecCode(e.target.value)} placeholder="ATLAS-XXXX-XXXX Recovery Code" className="w-full rounded border border-[#252A38] bg-[#07080D] px-3 py-2 font-mono text-[#E6A447]" />
              )}
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={authTab === "recover" ? "New Password" : "Password (min 8 chars)"} className="w-full rounded border border-[#252A38] bg-[#07080D] px-3 py-2 text-[#F2EFE8]" />
              <InstrumentButton
                onClick={async () => {
                  setFeedback("");
                  try {
                    if (authTab === "register") {
                      const r = await atlasApi.register(email, fullName || "Researcher", password);
                      setAuth(r.accessToken, r.user);
                      setIssuedRecovery(r.recoveryCode);
                    } else if (authTab === "login") {
                      const r = await atlasApi.login(email, password);
                      setAuth(r.accessToken, r.user);
                    } else {
                      const r = await atlasApi.recoverPassword(email, recCode, password);
                      setFeedback(r.message);
                    }
                  } catch (e) {
                    setFeedback(e instanceof Error ? e.message : "Auth failed");
                  }
                }}
              >
                {authTab === "register" ? "Create Account & Issue Recovery Code" : authTab === "login" ? "Sign In" : "Reset Password"}
              </InstrumentButton>
            </div>
          )}
          {feedback && <p className="text-[#8FB4FF]">{feedback}</p>}
        </section>

        <section className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-[#F2EFE8]">Data Health & Compliance Lock</h2>
            <StatusBadge status={publicMode ? "PARTIAL" : "VERIFIED"} label={publicMode ? "PUBLIC MODE" : "PERSONAL MODE"} />
          </div>
          <p className="text-[#9A9FAE]">
            NSE/BSE official Bhavcopy data is licensed for single-user personal research. Enabling Public Mode locks exchange feeds across all routes until an exchange redistribution feed is connected.
          </p>
          <div className="flex flex-wrap gap-2">
            <InstrumentButton
              variant={publicMode ? "primary" : "secondary"}
              onClick={async () => {
                const res = await atlasApi.setMode(!publicMode);
                setPublicMode(res.publicMode);
              }}
            >
              Switch to {publicMode ? "Personal Research Mode" : "Public Compliance Mode"}
            </InstrumentButton>
            <InstrumentButton
              variant="secondary"
              onClick={async () => {
                await atlasApi.refreshDataHealth();
                setHealth(await atlasApi.dataHealth());
              }}
            >
              Re-run Bhavcopy Ingestion
            </InstrumentButton>
          </div>
          {health && (
            <pre className="max-h-48 overflow-auto rounded border border-[#252A38] bg-[#07080D] p-3 font-mono text-[11px] text-[#9A9FAE]">
              {JSON.stringify(health, null, 2)}
            </pre>
          )}
        </section>
      </div>
    </div>
  );
}
