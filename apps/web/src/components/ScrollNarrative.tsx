"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AtlasLogo } from "@atlas/ui";

interface ChapterDef {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  cta?: boolean;
}

const CHAPTERS: ChapterDef[] = [
  {
    id: "arrival",
    eyebrow: "01 · Arrival",
    title: "The world moves on information.",
    body: "See the market. Understand it. Trade smarter. No visual noise, no wall of boxes — one living financial instrument.",
  },
  {
    id: "signal",
    eyebrow: "02 · The Signal",
    title: "Every move begins as a single trace.",
    body: "One price, traced cleanly through time against an obsidian coordinate field. Scroll to watch market structure form.",
  },
  {
    id: "structure",
    eyebrow: "03 · Structure",
    title: "Signals crystallise into structure.",
    body: "Hollow Ice candles mark rising sessions; filled Coral candles mark falling sessions, anchored by real turnover underneath.",
  },
  {
    id: "sectors",
    eyebrow: "04 · Market Breadth",
    title: "Securities gather into rotating sectors.",
    body: "6,700 NSE and BSE equities grouped by ISIN into sectoral pools so you see where leadership is broad or narrow.",
  },
  {
    id: "lenses",
    eyebrow: "05 · Five Lenses",
    title: "Five views on one instrument.",
    body: "Price, Business Statements, Corporate Events, Derivatives Chain, and Risk & Volatility — morphed in place without tabs.",
  },
  {
    id: "evidence",
    eyebrow: "06 · Evidence Graph",
    title: "Claims stay tethered to dated sources.",
    body: "Every calculation traces back to official NSE/BSE UDiFF Bhavcopy, AMFI NAV feeds, and RBI/Mint wires with zero invented figures.",
  },
  {
    id: "derivatives",
    eyebrow: "07 · Derivatives",
    title: "Convexity, not guesswork.",
    body: "Black-Scholes Greeks, open-interest density across strikes, max-pain estimates, and interactive scenario sliders.",
  },
  {
    id: "replay",
    eyebrow: "08 · Causal Replay",
    title: "Test conviction without hindsight.",
    body: "Server-side date truncation ensures future candles never leak backward into your replay or backtesting assumptions.",
  },
  {
    id: "ai-discipline",
    eyebrow: "09 · AI Verification",
    title: "Intelligence without hallucination.",
    body: "Deterministic tools check every number before prose reaches the drawer — clearly separating facts, interpretations, and missing data.",
  },
  {
    id: "entry",
    eyebrow: "10 · The Instrument",
    title: "Complex markets. Quiet clarity.",
    body: "Enter the live Obsidian workspace powered by verified local NSE/BSE EOD archives.",
    cta: true,
  },
];

// Deterministic PRNG for geometry only (never presented as market prices)
function makePrng(startSeed: number) {
  let s = startSeed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function ScrollNarrative() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeChapter, setActiveChapter] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);

    const canvas = canvasRef.current;
    if (!canvas) {
      return () => mq.removeEventListener("change", onChange);
    }
    const g = canvas.getContext("2d");
    if (!g) {
      return () => mq.removeEventListener("change", onChange);
    }

    const rnd = makePrng(42);
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
    const walk = (n: number, step: number) => {
      let y = 0;
      const arr: number[] = [];
      for (let i = 0; i < n; i++) {
        y += (rnd() - 0.47) * step;
        arr.push(y);
      }
      const lo = Math.min(...arr);
      const hi = Math.max(...arr) || 1;
      return arr.map((q) => (q - lo) / (hi - lo));
    };

    const ridges = [walk(90, 1), walk(90, 1), walk(90, 1)];
    const linePts = walk(120, 1);
    const candleShapes = (() => {
      let prev = 0.25;
      return Array.from({ length: 24 }, () => {
        const cl = Math.max(0.08, Math.min(0.92, prev + (rnd() - 0.44) * 0.2));
        const o = prev;
        prev = cl;
        return { o, c: cl, h: Math.max(o, cl) + rnd() * 0.07, l: Math.min(o, cl) - rnd() * 0.07, v: 0.25 + rnd() * 0.75 };
      });
    })();
    const sectors = [
      ["Energy", 0.2],
      ["Banking", 0.19],
      ["IT", 0.16],
      ["Auto", 0.13],
      ["Health", 0.12],
      ["Infra", 0.11],
      ["Metals", 0.09],
    ] as const;
    const evNodes = [
      ["Price", -0.35, -0.3],
      ["Business", 0.35, -0.3],
      ["Events", -0.34, 0.3],
      ["Risk", 0.34, 0.3],
    ] as const;

    let W = window.innerWidth;
    let H = window.innerHeight;
    let N = W < 760 ? 1500 : 3200;
    let shapes: number[][][] = [];
    let phaseOffsets: number[] = [];
    let box = { x: W * 0.42, y: H * 0.2, w: W * 0.5, h: H * 0.62 };
    let smoothedP = mq.matches ? 9 : 0;
    let rafId = 0;
    let hidden = document.hidden;

    const buildShapes = () => {
      const m = W < 760;
      box = m ? { x: W * 0.07, y: H * 0.47, w: W * 0.86, h: H * 0.42 } : { x: W * 0.43, y: H * 0.19, w: W * 0.5, h: H * 0.64 };
      const at = (u: number, v: number): [number, number] => [box.x + u * box.w, box.y + v * box.h];
      // Build 6 key geometry keyframes distributed smoothly over 10 chapters
      const S: number[][][] = [[], [], [], [], [], []];
      for (let i = 0; i < N; i++) {
        const k = i / N;
        const r = rnd();
        // Shape 0: Horizon ribbon & particles
        {
          const u = rnd();
          const sp = gauss() * (0.02 + u * u * 0.18);
          S[0].push(r < 0.72 ? [W * (m ? u : 0.25 + u * 0.75), H * (0.74 - Math.pow(u, 2.1) * (m ? 0.25 : 0.48) + sp), 0] : [rnd() * W, H * (0.74 + Math.pow(rnd(), 2) * 0.25), 0]);
        }
        // Shape 1: Single Price Trace
        {
          const f = k * (linePts.length - 1);
          const a = Math.floor(f);
          const b = Math.min(a + 1, linePts.length - 1);
          const v = linePts[a] + (linePts[b] - linePts[a]) * (f - a);
          const [px, py] = at(k, 0.88 - v * 0.72 + gauss() * (r < 0.86 ? 0.004 : 0.06));
          S[1].push([px, py, 0]);
        }
        // Shape 2: Hollow Up (Ice) / Solid Down (Coral) Candlesticks + Volume
        {
          const j = i % candleShapes.length;
          const d = candleShapes[j];
          const cw = 1 / candleShapes.length;
          const yMap = (v: number) => 0.74 - v * 0.66;
          const up = d.c >= d.o;
          let u = (j + 0.5) * cw;
          let v: number;
          const tone = up ? 0 : 1; // 0 = Ice (#8FB4FF), 1 = Coral (#E8786B)
          if (r < 0.14) {
            v = yMap(d.l + rnd() * (d.h - d.l));
          } else if (r < 0.8) {
            const topY = yMap(Math.max(d.o, d.c));
            const botY = yMap(Math.min(d.o, d.c));
            let ex = rnd() - 0.5;
            let ey = rnd();
            if (up) {
              if (rnd() < 0.5) ex = rnd() < 0.5 ? -0.5 : 0.5;
              else ey = rnd() < 0.5 ? 0 : 1;
            }
            u += ex * cw * 0.62;
            v = topY + (botY - topY) * ey;
          } else {
            u += (rnd() - 0.5) * cw * 0.62;
            v = 1 - rnd() * d.v * 0.17;
          }
          const [px, py] = at(u, v);
          S[2].push([px, py, tone]);
        }
        // Shape 3: Sector Clusters
        {
          let q = rnd();
          let j = 0;
          while (j < 6 && q > sectors[j][1]) {
            q -= sectors[j][1];
            j++;
          }
          const ang = (j / 7) * Math.PI * 2 - 1.57;
          const cx = 0.5 + (j ? Math.cos(ang) * 0.36 : 0);
          const cy = 0.5 + (j ? Math.sin(ang) * 0.36 : 0);
          const z = rnd() * 2 - 1;
          const th = rnd() * Math.PI * 2;
          const rad = Math.min(box.w, box.h) * Math.sqrt(sectors[j][1]) * 0.28;
          const s = Math.sqrt(1 - z * z);
          const [px, py] = at(cx, cy);
          S[3].push([px + Math.cos(th) * s * rad, py + z * rad, j === 2 ? 2 : 0]);
        }
        // Shape 4: Evidence Graph & Payoff Arc
        {
          const e = evNodes[i % 4];
          const R = Math.min(box.w, box.h);
          let u = 0.5;
          let v = 0.5;
          const tone = i % 4 === 3 ? 1 : i % 4 === 0 ? 2 : 0;
          let dx = 0;
          let dy = 0;
          if (r < 0.35) {
            const th = rnd() * Math.PI * 2;
            const q = Math.sqrt(rnd()) * R * 0.11;
            dx = Math.cos(th) * q;
            dy = Math.sin(th) * q;
          } else if (r < 0.65) {
            u += e[1];
            v += e[2];
            const th = rnd() * Math.PI * 2;
            dx = Math.cos(th) * R * 0.055;
            dy = Math.sin(th) * R * 0.055;
          } else {
            const f = rnd();
            u += e[1] * f;
            v += e[2] * f;
            dy = Math.sin(f * Math.PI) * gauss() * 11;
          }
          const [px, py] = at(u, v);
          S[4].push([px + dx, py + dy, tone]);
        }
        // Shape 5: Final Horizon Sunrise Arc (Obsidian + Champagne)
        {
          const u = rnd();
          if (r < 0.58) {
            S[5].push([u * W, H * 0.74 + gauss() * 3, 2]);
          } else {
            const ang = Math.PI + u * Math.PI;
            S[5].push([
              W * 0.5 + Math.cos(ang) * Math.min(W * 0.22, 240),
              H * 0.74 + Math.sin(ang) * Math.min(W * 0.22, H * 0.26) + gauss() * 4,
              0,
            ]);
          }
        }
      }
      shapes = S;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      N = W < 760 ? 1500 : 3200;
      phaseOffsets = Array.from({ length: N }, (_, i) => (i * 0.618033) % 1);
      buildShapes();
    };

    resize();
    window.addEventListener("resize", resize);

    const onVisibility = () => {
      hidden = document.hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);

    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const ease = (v: number) => v * v * (3 - 2 * v);
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;

    const renderFrame = (ms: number) => {
      if (!hidden) {
        const span = Math.max(1, (trackRef.current?.offsetHeight || H * 10) - H);
        const chapterProgress = clamp(window.scrollY / span) * (CHAPTERS.length - 1);
        smoothedP = mq.matches ? Math.round(chapterProgress) : smoothedP + (chapterProgress - smoothedP) * 0.1;

        const rounded = Math.round(smoothedP);
        setActiveChapter((prev) => (prev !== rounded ? rounded : prev));

        const shapeProgress = (smoothedP / (CHAPTERS.length - 1)) * 5;
        const i0 = Math.min(4, Math.floor(shapeProgress));
        const f = shapeProgress - i0;
        const wl = smoothedP < 1.5 ? mix(H * 0.74, -40, ease(clamp(smoothedP / 1.5))) : smoothedP > 8 ? mix(-40, H * 0.74, ease(clamp((smoothedP - 8) / 1.8))) : -40;

        g.globalAlpha = 1;
        g.fillStyle = "#07080D";
        g.fillRect(0, 0, W, H);

        // Obsidian horizon ridges at start & end
        const ridgeAlpha = smoothedP < 1.5 ? 1 : smoothedP > 8 ? clamp((smoothedP - 8.2) / 1.5) : 0;
        if (ridgeAlpha > 0) {
          g.globalAlpha = ridgeAlpha;
          ["#171A24", "#11131B", "#0B0D14"].forEach((col, j) => {
            const arr = ridges[j];
            const top = H * (0.18 - j * 0.045);
            g.fillStyle = col;
            g.beginPath();
            g.moveTo(-20, wl);
            arr.forEach((v, idx) => g.lineTo(-20 + (idx / (arr.length - 1)) * (W + 40), wl - v * top - 4));
            g.lineTo(W + 20, wl);
            g.fill();
          });
          g.globalAlpha = 1;
        }

        const timeSec = mq.matches ? 0 : ms / 1000;
        g.globalCompositeOperation = "lighter";
        for (let i = 0; i < N; i++) {
          const t = ease(clamp((f - 0.15 - phaseOffsets[i] * 0.25) / 0.45));
          const a = shapes[i0][i];
          const b = shapes[i0 + 1][i];
          const swirl = Math.sin(t * Math.PI) * (phaseOffsets[i] - 0.5) * 90;
          const x = mix(a[0], b[0], t) + swirl + (i0 === 0 ? Math.sin(timeSec * 0.5 + i) * 2 : 0);
          const y = mix(a[1], b[1], t) + swirl * 0.5;
          const tone = t < 0.5 ? a[2] : b[2];
          const sz = i % 97 === 0 ? 2.5 : i % 11 === 0 ? 1.8 : 1.15;
          g.globalAlpha = i % 97 === 0 ? 0.95 : 0.35 + phaseOffsets[i] * 0.55;
          // Strictly Obsidian Instrument Palette — ZERO GREEN
          g.fillStyle = tone === 1 ? "#E8786B" : tone === 2 ? "#D8B878" : "#8FB4FF";
          g.fillRect(x, y, sz, sz);
        }
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
      }

      if (!mq.matches) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      mq.removeEventListener("change", onChange);
    };
  }, []);

  const current = CHAPTERS[Math.min(CHAPTERS.length - 1, Math.max(0, activeChapter))];

  return (
    <div className="relative min-h-screen bg-[#07080D] text-[#F2EFE8]">
      <canvas ref={canvasRef} className="fixed inset-0 h-full w-full pointer-events-none" aria-hidden="true" />

      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-5 sm:px-10">
        <AtlasLogo />
        <Link
          href="/app"
          data-testid="skip-to-terminal"
          className="rounded-full border border-[#D8B878]/60 bg-[#11131B]/80 px-4 py-2 text-xs font-medium text-[#D8B878] backdrop-blur hover:border-[#D8B878] hover:bg-[#171A24]"
        >
          Skip to terminal →
        </Link>
      </header>

      {/* Active Editorial Copy Stage */}
      {!reducedMotion ? (
        <main className="fixed left-6 right-12 top-[16vh] z-10 max-w-xl sm:left-12">
          <div key={current.id} className="transition-opacity duration-300" data-testid="narrative-copy-stage">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#D8B878]">{current.eyebrow}</p>
            <h1 className="mt-3 font-display text-4xl font-normal leading-[1.05] tracking-[-0.015em] text-[#F2EFE8] sm:text-6xl">
              {current.title}
            </h1>
            <p className="mt-5 max-w-[38ch] text-sm leading-relaxed text-[#9A9FAE] sm:text-base">{current.body}</p>
            {current.cta && (
              <Link
                href="/app"
                data-testid="open-terminal-cta"
                className="mt-6 inline-block rounded-full border border-[#D8B878] bg-[#D8B878] px-6 py-2.5 text-sm font-medium text-[#07080D] hover:opacity-90"
              >
                Open ATLAS Horizon
              </Link>
            )}
          </div>
        </main>
      ) : (
        /* prefers-reduced-motion static accessible layout */
        <main className="mx-auto max-w-4xl space-y-6 px-6 pb-24 pt-28" data-testid="narrative-reduced-motion">
          {CHAPTERS.map((ch) => (
            <section key={ch.id} className="rounded-[8px] border border-[#252A38] bg-[#11131B] p-6">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#D8B878]">{ch.eyebrow}</p>
              <h2 className="mt-2 font-display text-2xl text-[#F2EFE8]">{ch.title}</h2>
              <p className="mt-2 text-sm text-[#9A9FAE]">{ch.body}</p>
            </section>
          ))}
          <Link href="/app" className="inline-block rounded-full bg-[#D8B878] px-6 py-2.5 text-sm font-medium text-[#07080D]">
            Open ATLAS Horizon →
          </Link>
        </main>
      )}

      {/* 10-Chapter Right Navigation Margin */}
      {!reducedMotion && (
        <nav aria-label="Scroll narrative chapters" className="fixed right-4 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5">
          {CHAPTERS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              aria-label={`Jump to chapter ${ch.eyebrow}`}
              aria-current={idx === activeChapter ? "true" : undefined}
              onClick={() => {
                const track = trackRef.current;
                if (!track) return;
                const span = track.offsetHeight - window.innerHeight;
                window.scrollTo({ top: (idx / (CHAPTERS.length - 1)) * span, behavior: "smooth" });
              }}
              className="group flex items-center justify-end py-1"
            >
              <span
                className={`block h-[2px] transition-all duration-300 ${
                  idx === activeChapter ? "w-7 bg-[#D8B878]" : "w-3 bg-[#252A38] group-hover:w-5 group-hover:bg-[#9A9FAE]"
                }`}
              />
            </button>
          ))}
        </nav>
      )}

      {/* Scroll Track Spacer for 10 Chapters */}
      {!reducedMotion && <div ref={trackRef} style={{ height: `${CHAPTERS.length * 95}vh` }} aria-hidden="true" />}

      {/* Source Disclosure Footer */}
      <footer className="fixed bottom-4 left-6 z-20 text-[11px] text-[#9A9FAE] sm:left-12">
        Illustrative geometric series for narrative demonstration · Live workspace queries NSE/BSE UDiFF Bhavcopy (2026-12-15 to 2026-12-29)
      </footer>
    </div>
  );
}
