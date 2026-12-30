"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { CandlePayload } from "@atlas/contracts";
import { AtlasChart } from "@atlas/charts";
import { AtlasLogo, StatusBadge } from "@atlas/ui";
import { formatINR } from "@atlas/shared";
import { compute_before_entry_local } from "@/lib/localDemoMath";

function mulberry32(seedInit: number) {
  let a = seedInit >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSampleSeries(): CandlePayload[] {
  const out: CandlePayload[] = [];
  let px = 2420.0;
  const rnd = mulberry32(1107);
  const baseDate = new Date("2026-08-03T10:00:00Z");
  for (let i = 0; i < 85; i++) {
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

const SECTOR_DEMO: Record<string, [number, string, string, string]> = {
  Banking: [1.2, "Credit growth leads the move", "Policy rate decision", "Bad loans & NIM compression"],
  IT: [-0.8, "Weak client spending weighs", "Quarterly constant-currency guidance", "US BFSI budget freeze & FX"],
  Energy: [0.6, "Refining margins support prices", "Crude inventory & crack spreads", "Sharp oil spike or windfall duty"],
  Auto: [1.9, "Wholesale dispatch beats sample estimates", "Monthly retail & wholesale sales", "Input steel & aluminum costs"],
  Pharma: [-0.3, "Profit booking after a multi-month run", "USFDA plant inspections & ANDA pipeline", "Regulatory observations"],
};

const FAQS = [
  {
    q: "Where do ATLAS Horizon prices come from?",
    a: "Personal local mode reads official NSE & BSE UDiFF Cash Bhavcopy, NSE Indices (ind_close_all), Security Delivery, and NSE FO Bhavcopy archives on your machine, plus live AMFI daily Mutual Fund NAVs and Mint/RBI RSS. Real-time streaming requires your own Groww/broker token or an exchange vendor licence.",
  },
  {
    q: "How is PUBLIC vs PERSONAL data isolation enforced?",
    a: "Switching to PUBLIC mode configures FastAPI to return HTTP 403 on exchange prices, forecasts, similar-day panels, replay, and paper trading, while keeping Trading Mirror, Risk Before Entry, Filing Changes, Thesis rationale, and static-knowledge AI functional.",
  },
  {
    q: "Does ATLAS Horizon issue stock tips or buy/sell calls?",
    a: "Never. Walk-forward statistical models suppress probabilities ('No reliable edge') whenever out-of-sample hit rates fail to beat naive always-up or momentum baselines.",
  },
  {
    q: "How does Ask ATLAS verify numbers?",
    a: "Every calculation runs in deterministic Python before any language model drafts text, and an automated verifier flags any figure absent from tool responses.",
  },
];

export function ScrollNarrative() {
  const sampleCandles = useMemo(() => buildSampleSeries(), []);
  const bloomRef = useRef<HTMLCanvasElement | null>(null);
  const orbRef = useRef<HTMLCanvasElement | null>(null);
  const landRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedSector, setSelectedSector] = useState<string>("Banking");
  const [heroChartMode, setHeroChartMode] = useState<"hollow" | "line">("hollow");
  const [showLiveChart, setShowLiveChart] = useState<boolean>(true);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [cap, setCap] = useState(500_000);
  const [entry, setEntry] = useState(1220);
  const [stop, setStop] = useState(1180);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const riskPreview = compute_before_entry_local(cap, 1.0, entry, stop);
  const sectorKeys = Object.keys(SECTOR_DEMO);
  const activeSector = SECTOR_DEMO[selectedSector] || SECTOR_DEMO.Banking;

  // Track thin right-edge scroll progress indicator cleanly
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(h > 0 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Dot-matrix Bloom (#bloom), Bayer Ordered-Dithered Orb (#orb), and Reaching Particle Figures Landscape (#land)
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const TAU = Math.PI * 2;
    const rand = mulberry32(4242);

    const makeOffscreen = (w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      return [c, ctx] as const;
    };

    // 1. Magnolia Bloom: offscreen painted petals sampled into crosses
    const [, b] = makeOffscreen(640, 640);
    const bp: [number, number, string, number, boolean][] = [];
    if (b) {
      [
        [-2.45, 230, "#8fa3b0"],
        [-1.95, 270, "#d8d4cc"],
        [-1.35, 285, "#eee6d6"],
        [-0.75, 270, "#8a949c"],
        [-0.25, 235, "#c9c4bc"],
        [2.9, 200, "#b0aaa2"],
      ].forEach(([a, l, col]) => {
        b.save();
        b.translate(320, 370);
        b.rotate(a as number);
        const g = b.createLinearGradient(0, 0, l as number, 0);
        g.addColorStop(0, "#7a4a38");
        g.addColorStop(0.35, col as string);
        g.addColorStop(1, "#343a42");
        b.fillStyle = g;
        b.beginPath();
        b.ellipse((l as number) / 2, 0, (l as number) / 2, (l as number) / 5, 0, 0, TAU);
        b.fill();
        b.strokeStyle = "#00000088";
        b.lineWidth = 4;
        b.beginPath();
        b.moveTo(30, 0);
        b.lineTo(l as number, 0);
        b.stroke();
        b.restore();
      });
      b.fillStyle = "#e0a84a";
      b.beginPath();
      b.arc(322, 372, 18, 0, TAU);
      b.fill();
      const px = b.getImageData(0, 0, 640, 640).data;
      for (let y = 0; y < 640; y += 8) {
        for (let x = 0; x < 640; x += 8) {
          const idx = (y * 640 + x) * 4;
          if (px[idx + 3] > 100 && rand() > 0.08) {
            bp.push([x, y, `rgb(${px[idx]},${px[idx + 1]},${px[idx + 2]})`, rand() * TAU, rand() < 0.06]);
          }
        }
      }
      for (let k = 0; k < 240; k++) {
        bp.push([150 + rand() * 340, 420 + rand() ** 2 * 200, "#8A8782", rand() * TAU, false]);
      }
    }

    // 2. Reaching particle figures sampled offscreen
    const [, f] = makeOffscreen(400, 260);
    const fp: [number, number, number][] = [];
    if (f) {
      f.strokeStyle = "#EEEAE4";
      f.fillStyle = "#EEEAE4";
      f.lineCap = "round";
      const limb = (w: number, ...p: number[]) => {
        f.lineWidth = w;
        f.beginPath();
        f.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) f.lineTo(p[i], p[i + 1]);
        f.stroke();
      };
      const person = (x: number, d: number, al: number) => {
        f.globalAlpha = al;
        f.beginPath();
        f.arc(x, 52, 14, 0, TAU);
        f.fill();
        limb(34, x, 88, x, 138);
        limb(16, x - 6, 142, x - 14, 190, x - 16, 240);
        limb(16, x + 6, 142, x + 12, 190, x + 18, 240);
        limb(11, x, 82, x + d * 34, 86, 200, 72);
        limb(11, x, 82, x - d * 22, 116, x - d * 28, 144);
      };
      person(125, 1, 0.45);
      person(275, -1, 1);
      const fd = f.getImageData(0, 0, 400, 260).data;
      let guard = 0;
      while (fp.length < 4800 && guard < 90_000) {
        guard++;
        const x = rand() * 400;
        const y = rand() * 260;
        const a = fd[((y | 0) * 400 + (x | 0)) * 4 + 3];
        if (rand() * 255 < a) fp.push([x, y, rand() * TAU]);
      }
    }

    const BM = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    let mx = -999;
    let my = -999;
    const onPointer = (e: PointerEvent) => {
      mx = e.clientX;
      my = e.clientY;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const fitCanvas = (c: HTMLCanvasElement | null, defaultH: number) => {
      if (!c) return null;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.bottom < -120 || r.top > window.innerHeight + 120) return null;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      const w = r.width;
      if (c.width !== ((w * d) | 0) || c.height !== ((defaultH * d) | 0)) {
        c.width = (w * d) | 0;
        c.height = (defaultH * d) | 0;
        c.style.height = `${defaultH}px`;
      }
      const g = c.getContext("2d");
      if (!g) return null;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, defaultH);
      return [g, w, defaultH, r] as const;
    };

    let raf = 0;
    let hidden = document.hidden;
    const onVis = () => {
      hidden = document.hidden;
    };
    document.addEventListener("visibilitychange", onVis);

    const drawFrame = (ms: number) => {
      const t = still ? 0 : ms / 1000;
      // 1) Magnolia cross bloom (trimmed top empty space so right visual aligns tightly with hero text)
      const cBloom = fitCanvas(bloomRef.current, 356);
      if (cBloom) {
        const [g, w, H, r] = cBloom;
        const s = Math.min(w, H) / 530;
        const ox = (w - 640 * s) / 2;
        const sp = still ? 0 : Math.min(1, window.scrollY / 650);
        for (const [x, y, col, ph, spark] of bp) {
          let X = ox + x * s + Math.sin(t * 0.8 + y / 70) * 3.5;
          let Y = (y - 68) * s + Math.cos(t * 0.7 + x / 80) * 2.8;
          X += Math.cos(ph * 3) * sp * sp * (110 + ph * 45);
          Y += Math.sin(ph * 5) * sp * sp * (80 + ph * 28) + sp * 100;
          const dx = X - (mx - r.left);
          const dy = Y - (my - r.top);
          const q = Math.hypot(dx, dy);
          if (q > 0 && q < 88) {
            X += (dx / q) * (88 - q) * 0.45;
            Y += (dy / q) * (88 - q) * 0.45;
          }
          const z = (spark ? 4.2 : 2.5) * s * (0.78 + 0.22 * Math.sin(t * 2 + ph));
          g.fillStyle = spark ? "#EEEAE4" : col;
          g.fillRect(X - z, Y - 0.8, z * 2, 1.6);
          g.fillRect(X - 0.8, Y - z, 1.6, z * 2);
        }
      }

      // 2) Bayer 4x4 Ordered-Dithered Orb
      const cOrb = fitCanvas(orbRef.current, 360);
      if (cOrb) {
        const [g, w, H, r] = cOrb;
        const p = still ? 1 : Math.max(0, Math.min(1, (window.innerHeight - r.top) / (window.innerHeight + H)));
        const cx = w / 2;
        const cy = H / 2;
        const rad = Math.min(w, H) * (0.2 + p * 0.22);
        const lx = Math.cos(p * 7 + t * 0.22) * 0.8;
        const ly = -0.5;
        g.fillStyle = "#EEEAE4";
        for (let y = 0; y < H; y += 4) {
          for (let x = 0; x < w; x += 4) {
            const u = (x - cx) / rad;
            const v = (y - cy) / rad;
            const q = u * u + v * v;
            let l = 0;
            if (q < 1) {
              const z = Math.sqrt(1 - q);
              const lat = Math.sin(Math.asin(v) * 9 + Math.sin(u * 4 + t + p * 14) * 1.5);
              l = Math.max(0, u * lx + v * ly + z * 0.6) * (0.75 + 0.25 * lat);
            } else {
              l = Math.max(0, 0.35 - (Math.sqrt(q) - 1)) * (0.6 + 0.4 * Math.sin(Math.atan2(v, u) * 5 - t));
            }
            if (l > (BM[((x / 4) & 3) + ((y / 4) & 3) * 4] + 0.5) / 16) {
              g.fillRect(x, y, 2.5, 2.5);
            }
          }
        }
      }

      // 3) Reaching Figures + Flowing Contours Landscape
      const cLand = fitCanvas(landRef.current, 310);
      if (cLand) {
        const [g, w, H, r] = cLand;
        const p = still ? 1 : Math.max(0, Math.min(1, (window.innerHeight - r.top) / (H * 0.95)));
        const m = (1 - p) * (1 - p);
        g.fillStyle = "#EEEAE4";
        for (let l = 0; l < 24; l++) {
          for (let k = 0; k < 360; k++) {
            const u = (k + ((l * 0.37) % 1)) / 360;
            const y = 115 + l * 8.2 + Math.sin(u * 5 + l * 0.22 + t * 0.5 + p * 4) * (28 + m * 38) + Math.sin(u * 13 - t * 0.3) * 6 + u * u * l * 3.2;
            g.globalAlpha = (l % 5 === 0 ? 0.78 : 0.26) * (1 - l / 30);
            g.fillRect(u * w + Math.sin(k * 7 + l) * 4, y + Math.sin(k * 13 + l * 3) * 4, 1.4, 1.4);
          }
        }
        const s = 1.05;
        for (const [x, y, ph] of fp) {
          g.globalAlpha = (x < 200 ? 0.4 : 0.9) * (0.6 + 0.4 * Math.sin(t * 2 + ph));
          g.fillRect(
            w / 2 + (x - 200) * s + Math.sin(t + ph) * 1.1 + Math.cos(ph * 7) * m * 320 + (x < 200 ? -1 : 1) * m * 90,
            y * s - 56 + Math.cos(t + ph) + Math.sin(ph * 9) * m * 140,
            1.4,
            1.4
          );
        }
        for (let k = 0; k < 90; k++) {
          g.globalAlpha = 0.5;
          g.fillRect((k * 97.3) % w, (k * 53.7) % 120, 1.2, 1.2);
        }
        g.globalAlpha = 1;
      }
    };

    const tick = (ms: number) => {
      if (!hidden) drawFrame(ms);
      if (!still) raf = window.requestAnimationFrame(tick);
    };

    drawFrame(0);
    if (!still) raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-[#EEEAE4] relative">
      {/* Right-Edge Scene Scroll Indicator */}
      <div className="hidden lg:block fixed right-3 top-20 bottom-20 w-[1px] bg-[#2C2B28] z-20 pointer-events-none" aria-hidden="true">
        <div className="w-full bg-[#B99C72]" style={{ height: `${Math.round(scrollProgress * 100)}%` }} />
      </div>

      {/* Persistent Observatory Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#2C2B28] bg-[#0D0D0D]/95 backdrop-blur">
        <div className="mx-auto flex h-12 w-full max-w-[1800px] items-center justify-between px-4 sm:px-6 lg:px-10 xl:px-12">
          <AtlasLogo variant="wordmark" size={18} />
          <nav aria-label="Primary Homepage Sections" className="hidden md:flex items-center gap-8 text-[14px] text-[#8A8782]">
            <a href="#cap" className="hover:text-[#EEEAE4]">Capabilities</a>
            <a href="#explorer" className="hover:text-[#EEEAE4]">Explorer</a>
            <a href="#radar" className="hover:text-[#EEEAE4]">Radar</a>
            <a href="#faq" className="hover:text-[#EEEAE4]">Sources & FAQ</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/app?stage=settings"
              className="hidden sm:inline text-[13px] text-[#8A8782] hover:text-[#EEEAE4]"
            >
              Sign in
            </Link>
            <Link
              href="/app"
              data-testid="skip-to-terminal"
              className="rounded-[3px] border border-[#EEEAE4] bg-[#EEEAE4] px-4 py-1.5 text-[13px] font-medium text-[#0D0D0D] hover:bg-[#B99C72] hover:border-[#B99C72] transition-colors"
            >
              Open workspace →
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1800px] px-4 sm:px-6 lg:px-10 xl:px-12 pt-4 pb-8 md:pt-5 md:pb-10">
        {/* Scene 1: Magnolia Bloom + Observatory Hero */}
        <section className="grid gap-6 lg:gap-10 lg:grid-cols-12 lg:items-center" data-testid="home-hero-section">
          <div className="lg:col-span-6 space-y-4">
            <StatusBadge status="sample" label="SAMPLE ARTWORK & DEMO · TERMINAL USES REAL NSE/BSE EOD" />
            <h1 className="font-display text-5xl font-normal leading-[1.0] tracking-[-0.03em] text-[#EEEAE4] sm:text-7xl">
              Markets don&rsquo;t guess. <i className="italic text-[#B99C72]">Neither</i> should you.
            </h1>
            <p className="max-w-[54ch] text-[16px] leading-relaxed text-[#8A8782]">
              A research environment for NSE and BSE that connects price, volume, filings and news — then shows the evidence behind every observation.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/app"
                data-testid="open-terminal-cta"
                className="rounded-[3px] bg-[#EEEAE4] px-6 py-2.5 text-[14px] font-medium text-[#0D0D0D] hover:bg-[#B99C72] transition-colors"
              >
                Explore the market →
              </Link>
              <a
                href="#explorer"
                className="rounded-[3px] border border-[#2C2B28] px-5 py-2.5 text-[14px] text-[#EEEAE4] hover:border-[#B99C72]"
              >
                Watch how it works
              </a>
            </div>
          </div>
          <div className="lg:col-span-6">
            <canvas ref={bloomRef} className="w-full" aria-hidden="true" />
          </div>
        </section>

        {/* Scene 2: One Investigation, Start to Finish */}
        <section id="cap" className="mt-5 md:mt-6 space-y-5">
          <h2 className="font-display text-4xl font-normal tracking-[-0.025em] text-[#EEEAE4] sm:text-5xl">
            One investigation, <i className="italic text-[#B99C72]">start to finish</i>
          </h2>
          <div className="grid gap-6 lg:gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Discover",
                desc: "Find what is moving and why it cleared liquidity thresholds.",
                items: ["Market breadth (NSE Cash)", "Sqrt-scaled sector map", "Delivery % surges", "Radial Opportunity Radar"],
                href: "/app?stage=radar",
              },
              {
                title: "Understand",
                desc: "Read the business, filings, and historical reactions together.",
                items: ["Filing Changes (QoQ/YoY)", "ATLAS Read similar days", "Thesis invalidation rules", "Peer multiples & cash flow"],
                href: "/app?stage=company",
              },
              {
                title: "Test",
                desc: "Validate an idea causally before capital is committed.",
                items: ["Statutory-cost backtester", "Purged walk-forward forecast", "Server-blocked Replay", "Simulated paper desk"],
                href: "/app?stage=research",
              },
              {
                title: "Protect",
                desc: "Audit position risk, exposure concentration, and option payoffs.",
                items: ["Risk Before Entry check", "Trading Mirror mistake log", "Put-call parity IV & Greeks", "DPDP JSON export & audit"],
                href: "/app?stage=portfolio",
              },
            ].map((col) => (
              <Link
                key={col.title}
                href={col.href}
                className="group border-t border-[#2C2B28] pt-5 block hover:border-[#B99C72] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-medium text-[#EEEAE4] font-sans">{col.title}</h3>
                  <span className="font-mono text-[12px] text-[#8A8782] group-hover:text-[#B99C72]">Open →</span>
                </div>
                <p className="mt-2 text-[14px] text-[#8A8782]">{col.desc}</p>
                <ul className="mt-4 space-y-1.5 text-[13px] text-[#8A8782]">
                  {col.items.map((it) => (
                    <li key={it}>• {it}</li>
                  ))}
                </ul>
              </Link>
            ))}
          </div>
        </section>

        {/* Scene 3: Dithered Rotating Orb + Interactive Sector Explorer & Chart Preview */}
        <section id="explorer" className="mt-12 grid gap-8 border-t border-[#2C2B28] pt-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <canvas ref={orbRef} className="w-full" aria-hidden="true" />
          </div>
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-4xl font-normal tracking-[-0.025em] text-[#EEEAE4] sm:text-5xl">
                Ask the market <i className="italic text-[#B99C72]">why</i>
              </h2>
              <button
                type="button"
                onClick={() => setShowLiveChart((s) => !s)}
                className="rounded-[3px] border border-[#2C2B28] bg-[#151515] px-3 py-1 font-mono text-[12px] text-[#B99C72] hover:border-[#B99C72]"
              >
                {showLiveChart ? "Hide Chart Preview" : "Show Interactive Chart"}
              </button>
            </div>

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sample sector drivers">
              {sectorKeys.map((sec) => {
                const pressed = selectedSector === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => setSelectedSector(sec)}
                    className={`rounded-[3px] border px-4 py-1.5 text-[13px] transition-colors ${
                      pressed
                        ? "border-[#EEEAE4] bg-[#EEEAE4] text-[#0D0D0D] font-medium"
                        : "border-[#2C2B28] bg-transparent text-[#EEEAE4] hover:border-[#B99C72]"
                    }`}
                  >
                    {sec}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 border-l-2 border-[#B99C72] pl-4">
              <div className={`font-display text-4xl font-mono ${activeSector[0] >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>
                {activeSector[0] >= 0 ? `▲ +${activeSector[0]}%` : `▼ ${activeSector[0]}%`}
              </div>
              <p className="text-[16px] text-[#EEEAE4]">{activeSector[1]}.</p>
              <ul className="space-y-1 text-[13px] text-[#8A8782]">
                <li><strong className="text-[#EEEAE4] font-normal">Watch:</strong> {activeSector[2]}</li>
                <li><strong className="text-[#EEEAE4] font-normal">Risk:</strong> {activeSector[3]}</li>
                <li className="text-[#D4A857]">Simulated example, not live market data.</li>
              </ul>
            </div>

            {showLiveChart && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px] text-[#8A8782]">
                  <span>Sample Lightweight Charts geometry (zoom, pan & crosshair active)</span>
                  <button
                    type="button"
                    onClick={() => setHeroChartMode((m) => (m === "hollow" ? "line" : "hollow"))}
                    className="font-mono text-[#B99C72] hover:underline"
                  >
                    Mode: {heroChartMode === "hollow" ? "Hollow Candles" : "Line"} (Switch)
                  </button>
                </div>
                <AtlasChart symbolLabel="SAMPLE-DEMO (NOT LIVE)" candles={sampleCandles} chartType={heroChartMode} height={290} />
              </div>
            )}
          </div>
        </section>

        {/* Scene 4: Opportunity Radar Hairline Table + Risk Sizing Calculator */}
        <section id="radar" className="mt-12 grid gap-8 border-t border-[#2C2B28] pt-10 lg:grid-cols-12 lg:items-start" data-testid="home-radar-demo">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-4xl font-normal tracking-[-0.025em] text-[#EEEAE4]">
                Opportunity <i className="italic text-[#B99C72]">Radar</i>
              </h2>
              <Link href="/app?stage=radar" className="font-mono text-[12px] text-[#B99C72] hover:underline">
                Open 91-session NSE Radar →
              </Link>
            </div>
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-[#2C2B28] text-[12px] text-[#8A8782]">
                  <th className="py-3 font-normal">Sector</th>
                  <th className="py-3 font-normal">What was noticed</th>
                  <th className="py-3 font-normal">What to check</th>
                  <th className="py-3 text-right font-normal">Move</th>
                </tr>
              </thead>
              <tbody>
                {sectorKeys.map((sec) => {
                  const row = SECTOR_DEMO[sec];
                  return (
                    <tr key={sec} className="border-b border-[#2C2B28]/70 hover:bg-[#151515]">
                      <td className="py-3.5 text-[#EEEAE4]">{sec}</td>
                      <td className="py-3.5 text-[#8A8782]">{row[1]}</td>
                      <td className="py-3.5 text-[#8A8782]">{row[2]}</td>
                      <td className={`py-3.5 text-right font-mono ${row[0] >= 0 ? "text-[#EEEAE4]" : "text-[#B8796A]"}`}>
                        {row[0] >= 0 ? `▲ +${row[0]}%` : `▼ ${row[0]}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 border border-[#2C2B28] bg-[#151515] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-medium text-[#EEEAE4] font-sans">Risk Before Entry (Live Utility)</h3>
              <StatusBadge status="eod" label="PURE MATH" />
            </div>
            <p className="text-[13px] text-[#8A8782]">Works identically in Public or Personal mode — enter capital, entry, and stop to inspect exact Indian statutory sizing before placing any order.</p>
            <div className="grid grid-cols-3 gap-2 font-mono text-[13px]">
              <label className="text-[11px] text-[#8A8782]">
                Capital ₹
                <input type="number" value={cap} onChange={(e) => setCap(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
              </label>
              <label className="text-[11px] text-[#8A8782]">
                Entry ₹
                <input type="number" value={entry} onChange={(e) => setEntry(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
              </label>
              <label className="text-[11px] text-[#8A8782]">
                Stop ₹
                <input type="number" value={stop} onChange={(e) => setStop(Number(e.target.value))} className="mt-1 w-full rounded-[3px] border border-[#2C2B28] bg-[#0D0D0D] px-2 py-1 text-[#EEEAE4]" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-px border border-[#2C2B28] bg-[#2C2B28] font-mono text-[13px]">
              <div className="bg-[#0D0D0D] p-2.5"><span className="block text-[11px] text-[#8A8782]">Max Shares</span><span className="text-[#EEEAE4]">{riskPreview.qty}</span></div>
              <div className="bg-[#0D0D0D] p-2.5"><span className="block text-[11px] text-[#8A8782]">Exposure</span><span className="text-[#B99C72]">{formatINR(riskPreview.qty * entry)}</span></div>
              <div className="bg-[#0D0D0D] p-2.5"><span className="block text-[11px] text-[#8A8782]">At Risk (1%)</span><span className="text-[#B8796A]">{formatINR(riskPreview.riskInr)}</span></div>
            </div>
            <Link href="/app?stage=journal" className="inline-block font-mono text-[12px] text-[#B99C72] hover:underline">
              Open Trading Mirror & Risk Calculator →
            </Link>
          </div>
        </section>

        {/* Scene 5: Flowing Horizon Particle Landscape & Two Figures */}
        <section className="mt-12 space-y-4 border-t border-[#2C2B28] pt-6">
          <canvas ref={landRef} className="w-full" aria-hidden="true" />
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="font-display text-4xl font-normal leading-none tracking-[-0.025em] text-[#EEEAE4] sm:text-6xl">
              Intelligence that<br /><i className="italic text-[#B99C72]">works beside you</i>
            </h2>
            <Link
              href="/app"
              className="rounded-[3px] bg-[#EEEAE4] px-6 py-3 text-[14px] font-medium text-[#0D0D0D] hover:bg-[#B99C72] transition-colors"
            >
              Start researching →
            </Link>
          </div>
        </section>

        {/* Sources & FAQ */}
        <section id="faq" className="mt-12 space-y-4 border-t border-[#2C2B28] pt-10">
          <h2 className="font-display text-3xl font-normal text-[#EEEAE4]">Frequently Asked Questions & Trust Architecture</h2>
          <div className="divide-y divide-[#2C2B28] border-y border-[#2C2B28]">
            {FAQS.map((item, idx) => (
              <div key={idx} className="py-3.5">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="flex w-full items-center justify-between text-left text-[15px] font-medium text-[#EEEAE4]"
                >
                  <span>{item.q}</span>
                  <span className="font-mono text-[#B99C72]">{openFaq === idx ? "−" : "+"}</span>
                </button>
                {openFaq === idx && <p className="mt-2 max-w-[78ch] text-[14px] text-[#8A8782]">{item.a}</p>}
              </div>
            ))}
          </div>
        </section>

        {/* Four-Column Observatory Footer */}
        <footer className="mt-12 grid gap-8 border-t border-[#2C2B28] pt-8 pb-6 text-[13px] text-[#8A8782] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-3 font-medium text-[#EEEAE4]">Research</div>
            <ul className="space-y-1.5">
              <li><Link href="/app?stage=company" className="hover:text-[#EEEAE4]">Companies & Filing Diffs</Link></li>
              <li><Link href="/app?stage=universe" className="hover:text-[#EEEAE4]">Market Universe Treemap</Link></li>
              <li><Link href="/app?stage=derivatives" className="hover:text-[#EEEAE4]">Derivatives & Parity IV</Link></li>
            </ul>
          </div>
          <div>
            <div className="mb-3 font-medium text-[#EEEAE4]">Intelligence</div>
            <ul className="space-y-1.5">
              <li>Sources and dates shown</li>
              <li>Assumptions and baselines shown</li>
              <li>Uncertainty and gaps shown</li>
            </ul>
          </div>
          <div>
            <div className="mb-3 font-medium text-[#EEEAE4]">Practice</div>
            <ul className="space-y-1.5">
              <li><Link href="/app?stage=replay" className="hover:text-[#EEEAE4]">Causal Market Replay</Link></li>
              <li><Link href="/app?stage=research" className="hover:text-[#EEEAE4]">Statutory Strategy Lab</Link></li>
              <li><Link href="/app?stage=portfolio" className="hover:text-[#EEEAE4]">Portfolio & Simulated Desk</Link></li>
            </ul>
          </div>
          <div>
            <div className="mb-3 font-medium text-[#EEEAE4]">Important</div>
            <ul className="space-y-1.5">
              <li>Sample artwork · Local 91-day NSE EOD</li>
              <li>PUBLIC / PERSONAL compliance lock</li>
              <li>Not SEBI-registered investment advice</li>
            </ul>
          </div>
        </footer>
      </main>
    </div>
  );
}
