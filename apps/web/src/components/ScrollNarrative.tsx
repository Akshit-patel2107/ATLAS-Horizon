"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { CandlePayload } from "@atlas/contracts";
import { AtlasChart } from "@atlas/charts";
import { AtlasLogo, InstrumentButton, StatusBadge } from "@atlas/ui";
import { formatINR } from "@atlas/shared";
import { compute_before_entry_local } from "@/lib/localDemoMath";

// Deterministic labeled geometric series for public landing page demo (Section 10.1: explicitly labelled SAMPLE)
function buildSampleSeries(): CandlePayload[] {
  const out: CandlePayload[] = [];
  let px = 2420.0;
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const baseDate = new Date("2026-08-03T10:00:00Z");
  for (let i = 0; i < 90; i++) {
    const dt = new Date(baseDate.getTime() + i * 86400_000);
    if (dt.getDay() === 0 || dt.getDay() === 6) continue;
    const o = px;
    const c = Number((o * (1 + (rnd() - 0.48) * 0.024)).toFixed(2));
    const h = Number((Math.max(o, c) * (1 + rnd() * 0.008)).toFixed(2));
    const l = Number((Math.min(o, c) * (1 - rnd() * 0.008)).toFixed(2));
    const v = Math.round(350_000 + rnd() * 900_000);
    out.push({ timestamp: dt.toISOString(), timestampIst: dt.toISOString(), open: o, high: h, low: l, close: c, volume: v });
    px = c;
  }
  return out;
}

const SAMPLE_RADAR_ROWS = [
  { sym: "Sample EQ-A", sector: "Banking", chg: 2.15, deliv: 58.4, rs: 3.4 },
  { sym: "Sample EQ-B", sector: "IT", chg: 1.42, deliv: 49.1, rs: 1.9 },
  { sym: "Sample EQ-C", sector: "Energy", chg: 0.65, deliv: 62.0, rs: 2.1 },
  { sym: "Sample EQ-D", sector: "Pharma", chg: -0.92, deliv: 35.5, rs: -1.2 },
];

const FAQS = [
  {
    q: "Where do ATLAS Horizon prices come from?",
    a: "Personal local mode reads official NSE & BSE UDiFF Cash Bhavcopy, NSE Indices (ind_close_all), Security Delivery, and NSE FO Bhavcopy CSVs stored locally on your machine, plus live user-configured AMFI daily NAVs and Mint/RBI RSS. Real-time streaming requires your own Groww/broker token or an authorised vendor licence.",
  },
  {
    q: "Can I use this publicly without exchange vendor licences?",
    a: "No. ATLAS includes a strict server-side PUBLIC / PERSONAL switch. In PUBLIC mode, exchange price routes, forecasts, similar-day panels, replay, and paper trading return HTTP 403 while Trading Mirror, Risk Before Entry, Filing Changes, and Thesis rationale tracking remain active.",
  },
  {
    q: "Does ATLAS Horizon issue stock tips or buy/sell targets?",
    a: "Never. It is a read-only research terminal. Statistical walk-forward models only publish calibrated probabilities if out-of-sample tests beat baselines; otherwise they display 'No reliable edge' and suppress outputs.",
  },
  {
    q: "How does ATLAS AI prevent fabricated numbers?",
    a: "All arithmetic happens in deterministic Python services before any model writes text. The output verifier rejects any response containing a number absent from the tool outputs.",
  },
];

export function ScrollNarrative() {
  const sampleCandles = useMemo(() => buildSampleSeries(), []);
  const [heroMode, setHeroMode] = useState<"hollow" | "line">("hollow");
  const [demoChg, setDemoChg] = useState(1.0);
  const [demoDeliv, setDemoDeliv] = useState(45.0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [cap, setCap] = useState(500_000);
  const [entry, setEntry] = useState(1000);
  const [stop, setStop] = useState(960);

  const radarMatches = SAMPLE_RADAR_ROWS.filter((r) => r.chg >= demoChg && r.deliv >= demoDeliv);
  const riskDemo = compute_before_entry_local(cap, 1.0, entry, stop);

  return (
    <div className="min-h-screen bg-[#07080D] text-[#F2EFE8]">
      {/* Fixed 48px Header */}
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-[#252A38] bg-[#07080D]/95 px-6 backdrop-blur">
        <AtlasLogo variant="wordmark" size={18} />
        <div className="flex items-center gap-4 text-[13px]">
          <a href="#universe" className="hidden md:inline text-[#9A9FAE] hover:text-[#F2EFE8]">Universe</a>
          <a href="#intelligence" className="hidden md:inline text-[#9A9FAE] hover:text-[#F2EFE8]">AI & Proof</a>
          <a href="#faq" className="hidden md:inline text-[#9A9FAE] hover:text-[#F2EFE8]">Sources & FAQ</a>
          <Link
            href="/app"
            data-testid="skip-to-terminal"
            className="rounded-[3px] border border-[#D8B878] bg-[#D8B878] px-3.5 py-1 text-[13px] font-medium text-[#07080D] hover:opacity-90"
          >
            Open terminal →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1380px] space-y-12 px-6 py-10">
        {/* 1. Hero: Headline + One Plain Sentence + Real Interactive Working Chart */}
        <section className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-12 lg:items-center" data-testid="home-hero-section">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2">
              <StatusBadge status="sample" label="SAMPLE DATA FOR HERO DEMO · TERMINAL USES REAL NSE/BSE EOD" />
            </div>
            <h1 className="font-display text-4xl font-normal leading-[1.08] tracking-[-0.015em] text-[#F2EFE8] sm:text-5xl">
              Prove or disprove your market reason, backed by primary records.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#9A9FAE]">
              ATLAS Horizon is an obsidian-grade research environment for NSE and BSE equities, derivatives, and personal trade audits. Every metric carries a source, date, and explicit statistical caveat.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/app" data-testid="open-terminal-cta" className="rounded-[3px] border border-[#D8B878] bg-[#D8B878] px-5 py-2 text-[14px] font-medium text-[#07080D]">
                Launch Terminal Workspace
              </Link>
              <button
                type="button"
                onClick={() => setHeroMode((m) => (m === "hollow" ? "line" : "hollow"))}
                className="rounded-[3px] border border-[#252A38] bg-[#11131B] px-4 py-2 text-[13px] text-[#F2EFE8] hover:border-[#D8B878]"
              >
                Transition: {heroMode === "line" ? "Line → Candles" : "Candles → Line"}
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <AtlasChart symbolLabel="SAMPLE-DEMO (NOT LIVE PRICES)" candles={sampleCandles} chartType={heroMode} showSubPane="none" height={360} />
          </div>
        </section>

        {/* 2. Market Universe + Three Specific Answers */}
        <section id="universe" className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">02 · Market Universe (7,529 ISINs)</p>
            <h2 className="font-display text-3xl font-normal text-[#F2EFE8]">Where capital moves without mega-caps blinding everything else.</h2>
            <ul className="space-y-2 text-[14px] text-[#9A9FAE]">
              <li>1. <strong className="text-[#F2EFE8]">Breadth vs Index:</strong> Are advances actually broad, or are two heavyweights pulling NIFTY up?</li>
              <li>2. <strong className="text-[#F2EFE8]">Proportional Sector Treemap:</strong> Square-root turnover scaling prevents one stock or unclassified bucket from flattening all sectors.</li>
              <li>3. <strong className="text-[#F2EFE8]">Instant Liquidity Audit:</strong> Filter Mainboard, SME, ETF, or F&amp;O eligibility and inspect Delivery % side-by-side.</li>
            </ul>
          </div>
          <div className="lg:col-span-7 border border-[#252A38] bg-[#11131B] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#252A38] pb-2 text-[12px]">
              <span className="font-mono text-[#D8B878]">TREEMAP PREVIEW — SECTOR → SYMBOL (√TURNOVER)</span>
              <Link href="/app?stage=universe" className="text-[#8FB4FF] hover:underline">Explore Universe in Terminal →</Link>
            </div>
            <div className="grid grid-cols-3 gap-1 font-mono text-[12px]">
              <div className="bg-[#171A24] border border-[#8FB4FF]/40 p-3 col-span-2">
                <div className="text-[#9A9FAE]">Banking & Financial</div>
                <div className="mt-2 flex justify-between"><span className="text-[#F2EFE8]">HDFCBANK</span><span className="text-[#8FB4FF]">+1.18%</span></div>
                <div className="flex justify-between"><span className="text-[#F2EFE8]">ICICIBANK</span><span className="text-[#E8786B]">−0.24%</span></div>
              </div>
              <div className="bg-[#171A24] border border-[#E8786B]/40 p-3">
                <div className="text-[#9A9FAE]">Energy</div>
                <div className="mt-2 flex justify-between"><span className="text-[#F2EFE8]">RELIANCE</span><span className="text-[#E8786B]">−0.76%</span></div>
              </div>
              <div className="bg-[#171A24] border border-[#252A38] p-3">
                <div className="text-[#9A9FAE]">Healthcare</div>
                <div className="mt-2 flex justify-between"><span className="text-[#F2EFE8]">SUNPHARMA</span><span className="text-[#8FB4FF]">+0.54%</span></div>
              </div>
              <div className="bg-[#171A24] border border-[#252A38] p-3 col-span-2">
                <div className="text-[#9A9FAE]">IT & Capital Goods (Zoom to Company →)</div>
                <div className="mt-2 flex justify-between"><span className="text-[#F2EFE8]">TCS / INFY / LT</span><span className="text-[#9A9FAE]">Interactive in App</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Company Research & Filing Changes */}
        <section className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-2">
          <div className="space-y-3">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">03 · Company, Statements & Thesis Tracker</p>
            <h2 className="font-display text-3xl font-normal text-[#F2EFE8]">Statements, corporate events, and invalidation rules on one screen.</h2>
            <p className="text-[14px] text-[#9A9FAE]">
              Compare filings line-by-line in code (Filing Changes), inspect Standalone vs Consolidated ratios without silent mixing, and lock measurable invalidation rules inside Thesis Tracker (Holding / Weakening / Broken).
            </p>
          </div>
          <div className="border border-[#252A38] bg-[#11131B] p-4 font-mono text-[13px] space-y-2">
            <div className="flex justify-between border-b border-[#252A38] pb-1 text-[12px] text-[#D8B878]">
              <span>FILING DIFF EXAMPLE (DETERMINISTIC PYTHON)</span><span>ZERO LLM MATH</span>
            </div>
            <div className="flex justify-between"><span>Revenue Cr: 231,000 → 244,500</span><span className="text-[#8FB4FF]">+5.84% (p.15)</span></div>
            <div className="flex justify-between"><span>Net Debt / Equity: 0.42 → 0.39</span><span className="text-[#8FB4FF]">−7.14% (p.19)</span></div>
            <div className="flex justify-between"><span>+ Added: New Energy Capex Cr</span><span className="text-[#D8B878]">12,400 (p.21)</span></div>
          </div>
        </section>

        {/* 4. Interactive Radar Demo */}
        <section className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-12" data-testid="home-radar-demo">
          <div className="lg:col-span-5 space-y-3">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">04 · Interactive Rule Screener Demo</p>
            <h2 className="font-display text-3xl font-normal text-[#F2EFE8]">Filter on real Delivery % and relative strength — never black-box scores.</h2>
            <div className="flex flex-wrap gap-3 pt-1 text-[13px]">
              <label className="text-[#9A9FAE]">Min Chg %: <input type="number" step="0.5" value={demoChg} onChange={(e) => setDemoChg(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-0.5 font-mono text-[#F2EFE8]" /></label>
              <label className="text-[#9A9FAE]">Min Delivery %: <input type="number" step="5" value={demoDeliv} onChange={(e) => setDemoDeliv(Number(e.target.value))} className="w-16 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-0.5 font-mono text-[#F2EFE8]" /></label>
            </div>
          </div>
          <div className="lg:col-span-7 border border-[#252A38] bg-[#11131B]">
            <div className="border-b border-[#252A38] px-3 py-2 text-[12px] text-[#9A9FAE]">Sample Preview ({radarMatches.length} of 4 matched)</div>
            <table className="w-full font-mono text-[13px]">
              <tbody>
                {radarMatches.map((r) => (
                  <tr key={r.sym} className="h-[32px] border-b border-[#252A38]/60">
                    <td className="px-3 text-[#D8B878]">{r.sym}</td>
                    <td className="px-2 font-sans text-[#9A9FAE]">{r.sector}</td>
                    <td className="px-2 text-right text-[#8FB4FF]">+{r.chg}%</td>
                    <td className="px-3 text-right">Deliv {r.deliv}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5. Derivatives & Risk Before Entry */}
        <section className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-2">
          <div className="space-y-2">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">05 · Derivatives & Pre-Trade Risk Sizing</p>
            <h2 className="font-display text-3xl font-normal text-[#F2EFE8]">Know rupees at risk and option convexity before capital moves.</h2>
            <div className="flex flex-wrap gap-2 pt-2 text-[13px]">
              <label className="text-[#9A9FAE]">Capital ₹ <input type="number" value={cap} onChange={(e) => setCap(Number(e.target.value))} className="w-24 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-0.5 font-mono text-[#F2EFE8]" /></label>
              <label className="text-[#9A9FAE]">Entry ₹ <input type="number" value={entry} onChange={(e) => setEntry(Number(e.target.value))} className="w-20 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-0.5 font-mono text-[#F2EFE8]" /></label>
              <label className="text-[#9A9FAE]">Stop ₹ <input type="number" value={stop} onChange={(e) => setStop(Number(e.target.value))} className="w-20 rounded-[3px] border border-[#252A38] bg-[#11131B] px-2 py-0.5 font-mono text-[#F2EFE8]" /></label>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-px border border-[#252A38] bg-[#252A38] font-mono text-[13px]">
            <div className="bg-[#11131B] p-4"><div className="font-sans text-[12px] text-[#9A9FAE]">Recommended Qty</div><div className="mt-1 text-lg text-[#8FB4FF]">{riskDemo.qty} sh</div></div>
            <div className="bg-[#11131B] p-4"><div className="font-sans text-[12px] text-[#9A9FAE]">1% Risk + Costs</div><div className="mt-1 text-lg text-[#E8786B]">{formatINR(riskDemo.riskInr)}</div></div>
            <div className="bg-[#11131B] p-4"><div className="font-sans text-[12px] text-[#9A9FAE]">Capital Weight</div><div className="mt-1 text-lg text-[#D8B878]">{riskDemo.concPct}%</div></div>
          </div>
        </section>

        {/* 6 & 7. ATLAS Intelligence & Forecast Honesty */}
        <section id="intelligence" className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-2">
          <div className="border border-[#252A38] bg-[#11131B] p-4 space-y-2 text-[13px]">
            <p className="font-mono text-[12px] text-[#D8B878]">06 · ATLAS INTELLIGENCE EXAMPLE</p>
            <p className="font-medium text-[#F2EFE8]">Question: &ldquo;Why did breadth diverge from NIFTY 50 on 2026-12-29?&rdquo;</p>
            <p className="text-[#9A9FAE]"><strong className="text-[#8FB4FF]">Facts:</strong> NSE Cash Advances 1,441 vs Declines 2,217 (A/D 0.65); NIFTY closed 25,274.85 (−0.46%).</p>
            <p className="text-[#9A9FAE]"><strong className="text-[#E6A447]">Sources & Limits:</strong> NSE Indices EOD &amp; Cash Bhavcopy (2026-12-29 15:30 IST). Correlation observed; zero fabricated price targets.</p>
          </div>
          <div className="border border-[#252A38] bg-[#11131B] p-4 space-y-2 text-[13px]">
            <p className="font-mono text-[12px] text-[#D8B878]">07 · STATISTICAL FORECAST HONESTY</p>
            <p className="font-medium text-[#F2EFE8]">Every 1D / 5D / 20D model is tested walk-forward with a purge gap.</p>
            <p className="text-[#9A9FAE]">
              Models (Logistic Regression &amp; Boosted Stumps) must beat both the always-up base rate and 5D momentum net of costs out-of-sample — otherwise ATLAS displays <strong className="text-[#E6A447]">&ldquo;No reliable edge&rdquo;</strong> and withholds any directional probability. Disabled in PUBLIC mode pending SEBI RA/IA legal review.
            </p>
          </div>
        </section>

        {/* 8 & 9. Replay, Trading Mirror & Sources / Privacy / Limits */}
        <section className="grid gap-6 border-b border-[#252A38] pb-10 lg:grid-cols-2 text-[14px]">
          <div className="space-y-2">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">08 · Replay & Trading Mirror</p>
            <h3 className="font-display text-2xl text-[#F2EFE8]">Audit execution, setups, and mistakes without hindsight.</h3>
            <p className="text-[#9A9FAE]">Causal Replay truncates future bars server-side. Trading Mirror tags setups, holding periods, weekday win rates, mistake costs, and attached chart PNGs.</p>
          </div>
          <div className="space-y-2">
            <p className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#D8B878]">09 · Data Sources, Privacy & Limits</p>
            <h3 className="font-display text-2xl text-[#F2EFE8]">Strict Personal vs Public separation & DPDP portability.</h3>
            <p className="text-[#9A9FAE]">User broker tokens (Groww/Upstox/FYERS) stay encrypted at rest on the server and never serve third-party users. Full JSON data export &amp; cascade delete built in.</p>
          </div>
        </section>

        {/* 10. FAQ + Open Terminal */}
        <section id="faq" className="space-y-4 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-3xl font-normal text-[#F2EFE8]">Frequently Asked Questions</h2>
            <Link href="/app" className="rounded-[3px] border border-[#D8B878] bg-[#D8B878] px-5 py-2 text-[14px] font-medium text-[#07080D]">
              Open ATLAS Horizon →
            </Link>
          </div>
          <div className="divide-y divide-[#252A38] border border-[#252A38] bg-[#11131B]">
            {FAQS.map((f, idx) => (
              <div key={idx} className="p-4">
                <button type="button" onClick={() => setOpenFaq(openFaq === idx ? null : idx)} className="flex w-full items-center justify-between text-left text-[14px] font-medium text-[#F2EFE8]">
                  <span>{f.q}</span>
                  <span className="font-mono text-[#D8B878]">{openFaq === idx ? "−" : "+"}</span>
                </button>
                {openFaq === idx && <p className="mt-2 text-[13px] leading-relaxed text-[#9A9FAE]">{f.a}</p>}
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#252A38] px-6 py-4 text-center text-[12px] text-[#9A9FAE]">
        ATLAS Horizon · Hero chart uses labelled Sample data · Terminal Personal Mode reads local NSE/BSE EOD Bhavcopy (Zero Fake Live Claims) · Read-Only Software
      </footer>
    </div>
  );
}
