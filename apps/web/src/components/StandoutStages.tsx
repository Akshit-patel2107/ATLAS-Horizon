"use client";

import React, { useEffect, useState } from "react";
import { AtlasEChart } from "@atlas/charts";
import { EmptyState, InstrumentButton, InstrumentSkeleton, StatusBadge } from "@atlas/ui";
import { formatINR, formatPercentChange } from "@atlas/shared";
import { atlasApi } from "@/lib/api";
import { useAtlasStore } from "@/lib/store";

// ─── 1. THESIS TRACKER + FILING CHANGES ──────────────────────────────────────
export function ThesesStage() {
  const { token, subjects, publicMode } = useAtlasStore();
  const [list, setList] = useState<Awaited<ReturnType<typeof atlasApi.theses>>>([]);
  const [symbol, setSymbol] = useState(subjects[0] || "RELIANCE");
  const [title, setTitle] = useState("Margin expansion above 16%");
  const [rationale, setRationale] = useState("Core retail + digital cash flow offsets refining cyclicality.");
  const [condField, setCondField] = useState("close");
  const [condOp, setCondOp] = useState("lt");
  const [condThreshold, setCondThreshold] = useState(1100);
  const [observedEbitdaMargin, setObservedEbitdaMargin] = useState(16.8);

  const load = async () => {
    setList(await atlasApi.theses(token));
  };

  useEffect(() => {
    load().catch(() => {});
  }, [token, publicMode]);

  return (
    <div className="space-y-4" data-testid="stage-theses">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Thesis Tracker</h1>
          <p className="text-[13px] text-[#8A8782]">
            Record why you hold interest in a company and measurable invalidation triggers. Keeps original wording & evaluates evidence as Holding, Weakening, or Broken.
          </p>
        </div>
        <StatusBadge status={publicMode ? "sample" : "eod"} label={publicMode ? "PUBLIC: PRICE TRIGGERS PAUSED" : "PERSONAL: ALL TRIGGERS ACTIVE"} />
      </div>

      {/* Create Thesis Form */}
      <div className="border border-[#2C2B28] bg-[#151515] p-3 text-[13px] space-y-2">
        <div className="grid gap-2 sm:grid-cols-4">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Symbol / ISIN" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 font-mono text-[#EEEAE4]" />
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Thesis headline" className="sm:col-span-2 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]" />
          <select value={condField} onChange={(e) => setCondField(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]">
            <option value="close">Break if EOD Close</option>
            <option value="ebitdaMargin">Break if EBITDA Margin %</option>
            <option value="promoterPledgePct">Break if Promoter Pledge %</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder="Original thesis rationale..." className="flex-1 min-w-[220px] rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2.5 py-1.5 text-[#EEEAE4]" />
          <select value={condOp} onChange={(e) => setCondOp(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1.5 font-mono text-[#EEEAE4]">
            <option value="lt">&lt;</option>
            <option value="gt">&gt;</option>
          </select>
          <input type="number" value={condThreshold} onChange={(e) => setCondThreshold(Number(e.target.value))} className="w-24 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1.5 font-mono text-[#EEEAE4]" />
          {condField !== "close" && (
            <input type="number" step="0.1" value={observedEbitdaMargin} onChange={(e) => setObservedEbitdaMargin(Number(e.target.value))} placeholder="Latest value" className="w-24 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1.5 font-mono text-[#B99C72]" />
          )}
          <InstrumentButton
            variant="primary"
            onClick={async () => {
              await atlasApi.createThesis(
                {
                  instrumentId: symbol,
                  title,
                  rationale,
                  conditions: [
                    {
                      field: condField,
                      op: condOp,
                      threshold: condThreshold,
                      kind: condField === "close" ? "price" : "fundamental",
                      label: `Invalidates if ${condField} ${condOp} ${condThreshold}`,
                    },
                  ],
                  latestMetrics: condField === "close" ? {} : { [condField]: observedEbitdaMargin },
                },
                token
              );
              await load();
            }}
          >
            Lock Thesis
          </InstrumentButton>
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState title="No Theses Locked Yet" detail="Lock a measurable thesis above to track Holding / Weakening / Broken status against verified data." />
      ) : (
        <table className="w-full border border-[#2C2B28] bg-[#151515] text-[13px]">
          <thead className="border-b border-[#2C2B28] bg-[#1C1C1C] text-left text-[12px] text-[#8A8782]">
            <tr className="h-[32px]">
              <th className="px-3">Instrument</th>
              <th className="px-3">Thesis & Evidence</th>
              <th className="px-3">Status</th>
              <th className="px-3">Logged</th>
              <th className="px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id} className="border-b border-[#2C2B28]">
                <td className="px-3 py-2 font-mono text-[#B99C72]">{t.instrumentId}</td>
                <td className="px-3 py-2">
                  <div className="font-medium text-[#EEEAE4]">{t.title}</div>
                  <div className="text-[12px] text-[#8A8782]">&ldquo;{t.rationale}&rdquo;</div>
                  {t.evidence.map((ev, idx) => (
                    <div key={idx} className="mt-1 font-mono text-[12px] text-[#8A8782]">
                      • {ev.label}: observed={ev.observed ?? "—"} ({ev.state} · {ev.source})
                    </div>
                  ))}
                </td>
                <td className="px-3 py-2">
                  <StatusBadge status={t.status === "BROKEN" ? "unavailable" : t.status === "WEAKENING" ? "sample" : "live"} label={t.status} />
                </td>
                <td className="px-3 py-2 font-mono text-[12px] text-[#8A8782]">{t.createdAt.slice(0, 10)}</td>
                <td className="px-3 py-2 text-right">
                  <button type="button" onClick={async () => { await atlasApi.deleteThesis(t.id, token); await load(); }} className="text-[12px] text-[#B8796A] hover:underline">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ─── 2. JOURNAL + TRADING MIRROR + RISK BEFORE ENTRY ──────────────────────────
export function JournalStage() {
  const { token } = useAtlasStore();
  const [data, setData] = useState<Awaited<ReturnType<typeof atlasApi.journalTrades>> | null>(null);
  const [symbol, setSymbol] = useState("RELIANCE");
  const [side, setSide] = useState<"LONG" | "SHORT">("LONG");
  const [entryDt, setEntryDt] = useState("2026-12-22");
  const [exitDt, setExitDt] = useState("2026-12-26");
  const [entryPx, setEntryPx] = useState(1235);
  const [exitPx, setExitPx] = useState(1221);
  const [qty, setQty] = useState(25);
  const [setupTag, setSetupTag] = useState("Breakout");
  const [mistakeTag, setMistakeTag] = useState("Entered early");
  const [notes, setNotes] = useState("Followed volume surge on daily bar");
  const [shotUrl, setShotUrl] = useState("");

  // Risk Before Entry calculator state
  const [rCapital, setRCapital] = useState(500_000);
  const [rRiskPct, setRRiskPct] = useState(1.0);
  const [rEntry, setREntry] = useState(1221);
  const [rStop, setRStop] = useState(1190);
  const [rTarget, setRTarget] = useState(1290);
  const [riskOut, setRiskOut] = useState<Awaited<ReturnType<typeof atlasApi.riskBeforeEntry>> | null>(null);

  const load = async () => {
    setData(await atlasApi.journalTrades(token));
  };

  useEffect(() => {
    load().catch(() => {});
    atlasApi.riskBeforeEntry({ capitalInr: rCapital, riskPct: rRiskPct, entryPrice: rEntry, stopLossPrice: rStop, targetPrice: rTarget }).then(setRiskOut).catch(() => {});
  }, [token]);

  const m = data?.mirrorSummary;

  return (
    <div className="space-y-4" data-testid="stage-journal">
      <div className="border-b border-[#2C2B28] pb-2">
        <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Trading Mirror, Journal & Risk Before Entry</h1>
        <p className="text-[13px] text-[#8A8782]">
          Works in Personal and Public modes using user-entered numbers & trades. Tracks setup edge, weekday patterns, mistake costs, and screenshots.
        </p>
      </div>

      {/* Risk Before Entry Calculator */}
      <div className="border border-[#2C2B28] bg-[#151515] p-3 text-[13px] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-[#B99C72]">Risk Before Entry (Pre-Trade Sizing & Cost Check)</span>
          <InstrumentButton
            size="sm"
            variant="primary"
            onClick={async () => setRiskOut(await atlasApi.riskBeforeEntry({ capitalInr: rCapital, riskPct: rRiskPct, entryPrice: rEntry, stopLossPrice: rStop, targetPrice: rTarget }))}
          >
            Calculate Risk
          </InstrumentButton>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <label className="text-[12px] text-[#8A8782]">Capital ₹<input type="number" value={rCapital} onChange={(e) => setRCapital(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Risk %<input type="number" step="0.25" value={rRiskPct} onChange={(e) => setRRiskPct(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Entry ₹<input type="number" value={rEntry} onChange={(e) => setREntry(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Stop ₹<input type="number" value={rStop} onChange={(e) => setRStop(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" /></label>
          <label className="text-[12px] text-[#8A8782]">Target ₹<input type="number" value={rTarget} onChange={(e) => setRTarget(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" /></label>
        </div>
        {riskOut && (
          <div className="grid grid-cols-2 gap-px border border-[#2C2B28] bg-[#2C2B28] sm:grid-cols-5 font-mono text-[13px]">
            <div className="bg-[#0D0D0D] p-2"><span className="block text-[12px] text-[#8A8782]">Max Qty</span><span className="text-[#EEEAE4]">{riskOut.recommendedQuantity} sh</span></div>
            <div className="bg-[#0D0D0D] p-2"><span className="block text-[12px] text-[#8A8782]">Position Value</span>{formatINR(riskOut.grossPositionInr)}</div>
            <div className="bg-[#0D0D0D] p-2"><span className="block text-[12px] text-[#8A8782]">Rupees at Risk</span><span className="text-[#B8796A]">{formatINR(riskOut.rupeesAtRiskInr)}</span></div>
            <div className="bg-[#0D0D0D] p-2"><span className="block text-[12px] text-[#8A8782]">Concentration</span>{riskOut.concentrationPct}%</div>
            <div className="bg-[#0D0D0D] p-2"><span className="block text-[12px] text-[#8A8782]">R:R / Costs</span>{riskOut.rewardToRiskRatio ? `${riskOut.rewardToRiskRatio}x` : "—"} · {formatINR(riskOut.estimatedStatutoryCostsInr)}</div>
          </div>
        )}
      </div>

      {/* Add Trade Journal Entry */}
      <div className="border border-[#2C2B28] bg-[#151515] p-3 text-[13px] space-y-2">
        <div className="font-medium text-[#EEEAE4]">Log Trade to Trading Mirror</div>
        <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Symbol" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <select value={side} onChange={(e) => setSide(e.target.value as "LONG" | "SHORT")} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]">
            <option value="LONG">LONG</option><option value="SHORT">SHORT</option>
          </select>
          <input type="date" value={entryDt} onChange={(e) => setEntryDt(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <input type="date" value={exitDt} onChange={(e) => setExitDt(e.target.value)} className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <input type="number" value={entryPx} onChange={(e) => setEntryPx(Number(e.target.value))} placeholder="Entry" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <input type="number" value={exitPx} onChange={(e) => setExitPx(Number(e.target.value))} placeholder="Exit" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="Qty" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 font-mono text-[#EEEAE4]" />
          <input value={setupTag} onChange={(e) => setSetupTag(e.target.value)} placeholder="Setup" className="rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={mistakeTag} onChange={(e) => setMistakeTag(e.target.value)} placeholder="Mistake tag (e.g. Oversized, FOMO, None)" className="w-56 rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Trade execution notes..." className="flex-1 min-w-[200px] rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
          <label className="cursor-pointer rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[12px] text-[#8A8782]">
            Attach Chart PNG
            <input type="file" accept="image/*" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const rd = new FileReader();
              rd.onload = () => setShotUrl(String(rd.result || ""));
              rd.readAsDataURL(f);
            }} />
          </label>
          <InstrumentButton
            onClick={async () => {
              await atlasApi.addJournalTrade({ instrumentId: symbol, side, entryDate: entryDt, exitDate: exitDt, entryPrice: entryPx, exitPrice: exitPx, quantity: qty, setupTag, mistakeTags: mistakeTag ? [mistakeTag] : [], screenshotDataUrl: shotUrl, notes }, token);
              setShotUrl("");
              await load();
            }}
          >
            Save Trade
          </InstrumentButton>
        </div>
      </div>

      {/* Trading Mirror Summary */}
      {m && (
        <div className="grid gap-3 md:grid-cols-3 text-[13px]">
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="mb-2 font-medium text-[#B99C72]">By Setup ({m.closedTrades} closed · Win {m.winRatePct ?? "—"}%)</div>
            {m.bySetup.map((s) => (
              <div key={s.setup} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                <span>{s.setup} ({s.trades})</span>
                <span className={s.pnl >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatINR(s.pnl)}</span>
              </div>
            ))}
          </div>
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="mb-2 font-medium text-[#B99C72]">By Weekday & Holding Period</div>
            {m.byWeekday.map((w) => (
              <div key={w.weekday} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                <span>{w.weekday} ({w.trades})</span>
                <span className={w.pnl >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatINR(w.pnl)}</span>
              </div>
            ))}
            {m.byHoldingPeriod.map((h) => (
              <div key={h.bucket} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                <span>{h.bucket}</span>
                <span className={h.pnl >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatINR(h.pnl)}</span>
              </div>
            ))}
          </div>
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="mb-2 font-medium text-[#B8796A]">Repeated Mistakes Cost</div>
            {m.repeatedMistakes.length === 0 ? <p className="text-[12px] text-[#8A8782]">No mistake tags recorded yet.</p> : m.repeatedMistakes.map((rm) => (
              <div key={rm.mistake} className="flex justify-between h-[30px] items-center border-b border-[#2C2B28]/50 font-mono">
                <span>{rm.mistake} ({rm.count}x)</span>
                <span className={rm.pnl >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}>{formatINR(rm.pnl)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {data && data.trades.length > 0 && (
        <table className="w-full border border-[#2C2B28] bg-[#151515] text-[13px] font-mono">
          <thead className="border-b border-[#2C2B28] bg-[#1C1C1C] text-left text-[12px] text-[#8A8782]">
            <tr className="h-[32px]">
              <th className="px-3">Instrument</th><th className="px-2">Side</th><th className="px-2">Entry</th><th className="px-2">Exit</th>
              <th className="px-2 text-right">Qty</th><th className="px-2 text-right">P&L ₹</th><th className="px-2">Setup / Mistakes</th><th className="px-3 text-right">Del</th>
            </tr>
          </thead>
          <tbody>
            {data.trades.map((tr) => (
              <tr key={tr.id} className="h-[32px] border-b border-[#2C2B28]/60 hover:bg-[#1C1C1C]">
                <td className="px-3 text-[#B99C72]">{tr.instrumentId}</td>
                <td className="px-2">{tr.side}</td>
                <td className="px-2">{tr.entryDate} @ {tr.entryPrice}</td>
                <td className="px-2">{tr.exitDate ? `${tr.exitDate} @ ${tr.exitPrice}` : "OPEN"}</td>
                <td className="px-2 text-right">{tr.quantity}</td>
                <td className={`px-2 text-right ${tr.pnlInr >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>{formatINR(tr.pnlInr)}</td>
                <td className="px-2 font-sans text-[12px] text-[#8A8782]">{tr.setupTag} · {tr.mistakeTags.join(", ")}</td>
                <td className="px-3 text-right"><button type="button" onClick={async () => { await atlasApi.deleteJournalTrade(tr.id, token); await load(); }} className="text-[#B8796A] hover:underline">×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ─── 3. WALK-FORWARD STATISTICAL FORECASTING ENGINE ───────────────────────────
export function ForecastStage() {
  const { subjects, publicMode } = useAtlasStore();
  const [symbol, setSymbol] = useState(subjects[0] || "RELIANCE");
  const [horizon, setHorizon] = useState<1 | 5 | 20>(5);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    setErr(null);
    try {
      const [res, hist] = await Promise.all([atlasApi.runForecast(symbol, horizon), atlasApi.forecastHistory()]);
      setResult(res);
      setHistory(hist);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Forecast unavailable in PUBLIC mode");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!publicMode) run();
  }, [publicMode]);

  if (publicMode) {
    return (
      <EmptyState
        title="Statistical Forecasts Disabled in PUBLIC Mode"
        detail="Public security forecasts may require SEBI Research Analyst registration & legal counsel review. Toggle Personal Mode in header to run walk-forward research."
      />
    );
  }

  const metrics = (result?.metrics as Record<string, number>) || {};

  return (
    <div className="space-y-4" data-testid="stage-forecast">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2C2B28] pb-2">
        <div>
          <h1 className="font-display text-2xl font-medium text-[#EEEAE4]">Measured Statistical Forecasting & Track Record</h1>
          <p className="text-[13px] text-[#8A8782]">Purged walk-forward split only. Suppressed (&ldquo;No reliable edge&rdquo;) whenever out-of-sample fails to beat always-up & momentum baselines.</p>
        </div>
        <div className="flex items-center gap-2 text-[13px]">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-32 rounded-[3px] border border-[#2C2B28] bg-[#151515] px-2.5 py-1 font-mono text-[#EEEAE4]" />
          {([1, 5, 20] as const).map((h) => (
            <button key={h} type="button" onClick={() => setHorizon(h)} className={`rounded-[3px] border px-2 py-1 font-mono ${horizon === h ? "border-[#B99C72] text-[#B99C72]" : "border-[#2C2B28] text-[#8A8782]"}`}>
              {h}D
            </button>
          ))}
          <InstrumentButton variant="primary" onClick={run} disabled={loading}>Run Walk-Forward</InstrumentButton>
        </div>
      </div>

      {loading ? <InstrumentSkeleton lines={5} /> : err ? <EmptyState title="Forecast Blocked" detail={err} /> : result && (
        <div className="space-y-4">
          <div className="border border-[#2C2B28] bg-[#151515] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge status={result.edgePassed ? "live" : "unavailable"} label={String(result.status)} />
                <span className="font-medium text-[#EEEAE4]">{String(result.message)}</span>
              </div>
              <span className="font-mono text-[12px] text-[#8A8782]">OOS Samples: {String(result.samples)}</span>
            </div>
          </div>

          <div className="grid gap-px border border-[#2C2B28] bg-[#2C2B28] sm:grid-cols-3 lg:grid-cols-6 font-mono text-[13px]">
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Always-Up Base</div>{metrics.alwaysUpBaselineAccPct}%</div>
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Momentum Base</div>{metrics.momentumBaselineAccPct}%</div>
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Logistic OOS</div>{metrics.logisticAccPct}%</div>
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Boosted Stumps</div>{metrics.boostedStumpsAccPct}%</div>
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Brier Calibration</div>{metrics.brierCalibrationError}</div>
            <div className="bg-[#0D0D0D] p-2.5"><div className="text-[12px] text-[#8A8782]">Net After Costs</div>{metrics.netAvgSignalReturnPct}%</div>
          </div>

          {result.edgePassed ? (
            <div className="border border-[#EEEAE4]/40 bg-[#151515] p-3 font-mono text-[13px]">
              Calibrated {horizon}D Probability Up: <strong className="text-[#EEEAE4]">{String(result.latestProbabilityUpPct)}%</strong> · Historical 80% Range: {JSON.stringify(result.historical80PctRangePct)}
            </div>
          ) : (
            <div className="border border-[#D4A857]/40 bg-[#151515] p-3 text-[13px] text-[#D4A857]">
              No reliable edge — active probability forecast suppressed per Section 9 discipline. Showing historical OOS evaluation & baselines only.
            </div>
          )}

          {history.length > 0 && (
            <div className="border border-[#2C2B28] bg-[#151515]">
              <div className="border-b border-[#2C2B28] px-3 py-2 text-[12px] uppercase text-[#8A8782]">Saved Evaluation Log (All Runs Recorded)</div>
              <table className="w-full font-mono text-[13px]">
                <thead className="bg-[#1C1C1C] text-left text-[12px] text-[#8A8782]">
                  <tr className="h-[30px]"><th className="px-3">Instrument</th><th className="px-2">As Of</th><th className="px-2">Horizon</th><th className="px-2">Model</th><th className="px-2 text-right">Base Up%</th><th className="px-3 text-right">Edge?</th></tr>
                </thead>
                <tbody>
                  {history.slice(0, 12).map((h, i) => (
                    <tr key={i} className="h-[30px] border-t border-[#2C2B28]">
                      <td className="px-3 text-[#B99C72]">{String(h.instrumentId)}</td>
                      <td className="px-2">{String(h.asOfDate)}</td>
                      <td className="px-2">{String(h.horizonDays)}D</td>
                      <td className="px-2">{String(h.modelName)}</td>
                      <td className="px-2 text-right">{String(h.baseRateUpPct)}%</td>
                      <td className="px-3 text-right">{h.edgePassed ? "PASSED" : "SUPPRESSED"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
