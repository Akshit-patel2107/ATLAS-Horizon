"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AtlasChart, AtlasEChart } from "@atlas/charts";
import { AtlasLogo, FreshnessBadge, NarrativeLoader } from "@atlas/ui";
import { formatCompactINR, formatIndianGrouping, formatINR, formatIST, formatPercentChange } from "@atlas/shared";
import type {
  AIQueryResponse,
  BacktestResult,
  CandlePayload,
  DataQualityReport,
  IndicatorSeries,
  Instrument,
  MarketDataPoint,
  MarketIntelligenceSnapshot,
  OptionChainSnapshot,
  QuotePayload,
  RadarHit,
} from "@atlas/contracts";
import { atlasApi } from "@/lib/api";
import { Beacon, type CanvasIntent } from "./Beacon";
import { ContextStrata } from "./ContextStrata";
import { TheRibbon } from "./TheRibbon";
import { DepthLayer } from "./DepthLayer";

const DEFAULT_INTENT: CanvasIntent = {
  view: "instrument",
  instrumentId: "NSE:IDX:NIFTY50",
  label: "NIFTY50",
};

function AtlasCanvasInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [intent, setIntent] = useState<CanvasIntent>(() => {
    const v = searchParams.get("view") || "instrument";
    const inst = searchParams.get("instrument") || "NSE:IDX:NIFTY50";
    const q = searchParams.get("q") || "";
    if (v === "ai" && q) return { view: "ai", query: q, instrumentId: inst, label: `AI · ${q.slice(0, 20)}` };
    if (v === "breadth") return { view: "breadth", instrumentId: inst, label: "Market Breadth" };
    if (v === "radar") return { view: "radar", instrumentId: inst, label: "Opportunity Radar" };
    if (v === "derivatives") return { view: "derivatives", instrumentId: inst, label: `Options · ${inst.split(":").pop()}` };
    if (v === "company") return { view: "company", instrumentId: inst, label: `Company · ${inst.split(":").pop()}` };
    if (v === "portfolio") return { view: "portfolio", instrumentId: inst, label: "Portfolio" };
    if (v === "research") return { view: "research", instrumentId: inst, label: `Research · ${inst.split(":").pop()}` };
    if (v === "paper") return { view: "paper", instrumentId: inst, label: "Paper Desk" };
    if (v === "account") return { view: "account", instrumentId: inst, label: "Account" };
    return { view: "instrument", instrumentId: inst, label: inst.split(":").pop() || "NIFTY50" };
  });

  const [strata, setStrata] = useState<CanvasIntent[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [peers, setPeers] = useState<MarketDataPoint<QuotePayload>[]>([]);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providerName, setProviderName] = useState<string>("csv");
  const [depthMode, setDepthMode] = useState<"explore" | "analyse" | "professional">("analyse");

  // Instrument state
  const [timeframe, setTimeframe] = useState<"1d" | "5m">("1d");
  const [chartType, setChartType] = useState<"candlestick" | "heikin_ashi" | "line" | "area">("candlestick");
  const [supportLevel, setSupportLevel] = useState<string>("");
  const [quote, setQuote] = useState<MarketDataPoint<QuotePayload> | null>(null);
  const [candles, setCandles] = useState<CandlePayload[]>([]);
  const [qualityReport, setQualityReport] = useState<DataQualityReport | null>(null);
  const [indicators, setIndicators] = useState<Record<string, IndicatorSeries>>({});
  const [overlayFlags, setOverlayFlags] = useState({ ema20: true, ema50: true, bb: false, supertrend: false });
  const [chain, setChain] = useState<OptionChainSnapshot | null>(null);

  // Market Replay state (strictly causal)
  const [replayAllCandles, setReplayAllCandles] = useState<CandlePayload[]>([]);
  const [replayCursor, setReplayCursor] = useState<number>(30);

  // Market intel state
  const [intel, setIntel] = useState<MarketIntelligenceSnapshot | null>(null);

  // Radar state
  const [radarLogic, setRadarLogic] = useState<"AND" | "OR">("OR");
  const [minRsi, setMinRsi] = useState<number>(52);
  const [minRs, setMinRs] = useState<number>(0);
  const [radarHits, setRadarHits] = useState<RadarHit[]>([]);

  // Strategy builder state
  const [stratPreset, setStratPreset] = useState<"bull_call" | "iron_condor" | "straddle">("bull_call");
  const [stratResult, setStratResult] = useState<Awaited<ReturnType<typeof atlasApi.evaluateStrategy>> | null>(null);

  // Company state
  const [companyStatus, setCompanyStatus] = useState<{ status: string; message: string } | null>(null);
  const [compBasis, setCompBasis] = useState<"CONSOLIDATED" | "STANDALONE">("CONSOLIDATED");
  const [compRatios, setCompRatios] = useState<Record<string, number | null> | null>(null);
  const [importedStatements, setImportedStatements] = useState<
    { instrumentId: string; basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }[]
  >([]);

  // Auth / Portfolio / Paper / Account state
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<{ id: string; email: string; fullName: string } | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPass, setAuthPass] = useState("");
  const [authName, setAuthName] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [watchlist, setWatchlist] = useState<{ id: string; instrumentId: string; note: string; quote: { lastPrice: number; changePercent: number; dataType: string } | null }[]>([]);
  const [alerts, setAlerts] = useState<{ id: string; instrumentId: string; condition: string; targetPrice: number; active: boolean; triggered: boolean; referencePrice: number | null; dataType: string }[]>([]);
  const [alertCond, setAlertCond] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [alertTarget, setAlertTarget] = useState("");
  const [brokerCreds, setBrokerCreds] = useState<{ id: string; brokerName: string; label: string; maskedKey: string; policy: string; createdAt: string }[]>([]);
  const [brokerName, setBrokerName] = useState("zerodha");
  const [brokerApiKey, setBrokerApiKey] = useState("");
  const [brokerToken, setBrokerToken] = useState("");
  const [brokerConfirmed, setBrokerConfirmed] = useState(true);
  const [portfolioData, setPortfolioData] = useState<Record<string, unknown> | null>(null);
  const [newHoldSym, setNewHoldSym] = useState("NSE:EQ:RELIANCE");
  const [newHoldQty, setNewHoldQty] = useState("10");
  const [newHoldAvg, setNewHoldAvg] = useState("1200");
  const [paperOrders, setPaperOrders] = useState<Record<string, unknown>[]>([]);
  const [paperSide, setPaperSide] = useState<"BUY" | "SELL">("BUY");
  const [paperType, setPaperType] = useState<"MARKET" | "LIMIT" | "STOP_LOSS">("MARKET");
  const [paperQty, setPaperQty] = useState("5");
  const [paperLimit, setPaperLimit] = useState("0");

  // Research Backtest state
  const [btStrategy, setBtStrategy] = useState<"ema_crossover" | "rsi_mean_reversion" | "breakout_20">("ema_crossover");
  const [btResult, setBtResult] = useState<BacktestResult | null>(null);

  // AI state
  const [aiQueryInput, setAiQueryInput] = useState("");
  const [aiLang, setAiLang] = useState<string>("auto");
  const [aiResponse, setAiResponse] = useState<AIQueryResponse | null>(null);

  const currentInstrumentId = ("instrumentId" in intent && intent.instrumentId) || "NSE:IDX:NIFTY50";

  const dispatchIntent = useCallback(
    (next: CanvasIntent) => {
      setStrata((prev) => {
        const filtered = prev.filter((item) => item.label !== intent.label);
        return [intent, ...filtered].slice(0, 3);
      });
      setIntent(next);
    },
    [intent]
  );

  // Load instruments once and restore persisted session
  useEffect(() => {
    atlasApi.instruments().then(setInstruments).catch(() => {});
    const savedTok = typeof window !== "undefined" ? window.localStorage.getItem("atlas_access_token") : null;
    if (savedTok) {
      atlasApi
        .me(savedTok)
        .then((u) => {
          setAuthToken(savedTok);
          setCurrentUser(u);
        })
        .catch(() => {
          window.localStorage.removeItem("atlas_access_token");
        });
    }
  }, []);

  // Load peers for The Ribbon whenever instrument changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pList = await atlasApi.peers(currentInstrumentId);
        const quotes = await Promise.all(
          pList.slice(0, 6).map((p) => atlasApi.quote(p.instrumentId, providerName).catch(() => null))
        );
        if (!cancelled) setPeers(quotes.filter((x): x is MarketDataPoint<QuotePayload> => x !== null));
      } catch {
        if (!cancelled) setPeers([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentInstrumentId, providerName]);

  // Load active view data
  useEffect(() => {
    let cancelled = false;
    setErrorMsg(null);
    const nowIst = new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }) + " IST";

    (async () => {
      try {
        if (intent.view === "instrument") {
          setLoadingMsg(`Fetching ${intent.instrumentId} · ${nowIst}`);
          const [q, c, ind, ch] = await Promise.all([
            atlasApi.quote(intent.instrumentId, providerName),
            atlasApi.candles(intent.instrumentId, timeframe, 120, providerName),
            atlasApi.indicators(intent.instrumentId, timeframe, 120, providerName),
            atlasApi.optionChain(intent.instrumentId).catch(() => null),
          ]);
          if (cancelled) return;
          setQuote(q);
          setCandles(c.candles);
          setQualityReport(c.qualityReport);
          setIndicators(ind.indicators);
          setChain(ch);
        } else if (intent.view === "breadth") {
          setLoadingMsg(`Computing market breadth & 11 sectoral relative strengths · ${nowIst}`);
          const mi = await atlasApi.marketIntelligence(providerName);
          if (!cancelled) setIntel(mi);
        } else if (intent.view === "radar") {
          setLoadingMsg(`Scanning NSE equities with Opportunity Radar · ${nowIst}`);
          const res = await atlasApi.runScanner({
            logic: radarLogic,
            conditions: [
              { field: "rsi14", op: "gte", value: minRsi },
              { field: "relativeStrength20d", op: "gte", value: minRs },
            ],
          });
          if (!cancelled) setRadarHits(res.hits);
        } else if (intent.view === "derivatives") {
          setLoadingMsg(`Building Black-Scholes option surface for ${intent.instrumentId} · ${nowIst}`);
          const ch = await atlasApi.optionChain(intent.instrumentId);
          if (cancelled) return;
          setChain(ch);
          const atm = ch.strikes[Math.floor(ch.strikes.length / 2)]?.strike || ch.spotPrice;
          const step = ch.strikes.length > 1 ? ch.strikes[1].strike - ch.strikes[0].strike : 50;
          const legs =
            stratPreset === "bull_call"
              ? [
                  { side: "BUY", optionType: "CE", strike: atm, premium: 190, qtyLots: 1 },
                  { side: "SELL", optionType: "CE", strike: atm + step * 3, premium: 95, qtyLots: 1 },
                ]
              : stratPreset === "straddle"
                ? [
                    { side: "BUY", optionType: "CE", strike: atm, premium: 190, qtyLots: 1 },
                    { side: "BUY", optionType: "PE", strike: atm, premium: 175, qtyLots: 1 },
                  ]
                : [
                    { side: "SELL", optionType: "CE", strike: atm + step * 2, premium: 110, qtyLots: 1 },
                    { side: "BUY", optionType: "CE", strike: atm + step * 4, premium: 55, qtyLots: 1 },
                    { side: "SELL", optionType: "PE", strike: atm - step * 2, premium: 105, qtyLots: 1 },
                    { side: "BUY", optionType: "PE", strike: atm - step * 4, premium: 50, qtyLots: 1 },
                  ];
          const sr = await atlasApi.evaluateStrategy({
            spot: ch.spotPrice,
            lotSize: 75,
            daysToExpiry: ch.daysToExpiry,
            vol: 0.135,
            legs,
          });
          if (!cancelled) setStratResult(sr);
        } else if (intent.view === "company") {
          setLoadingMsg(`Inspecting corporate statements for ${intent.instrumentId} · ${nowIst}`);
          const st = await atlasApi.fundamentals(intent.instrumentId);
          if (!cancelled) setCompanyStatus(st);
        } else if (intent.view === "research") {
          setLoadingMsg(`Running causal bar-by-bar backtest (${btStrategy}) · ${nowIst}`);
          const [bt, cRes] = await Promise.all([
            atlasApi.runBacktest({
              instrumentId: intent.instrumentId,
              strategy: btStrategy,
              timeframe: "1d",
            }),
            atlasApi.candles(intent.instrumentId, "1d", 90, providerName),
          ]);
          if (!cancelled) {
            setBtResult(bt);
            setReplayAllCandles(cRes.candles);
            setReplayCursor(Math.min(30, cRes.candles.length));
          }
        } else if (intent.view === "ai") {
          setLoadingMsg(`Orchestrating ATLAS specialist agents · ${nowIst}`);
          setAiQueryInput(intent.query);
          const res = await atlasApi.aiQuery(intent.query, aiLang === "auto" ? undefined : aiLang, authToken);
          if (!cancelled) setAiResponse(res);
        } else if ((intent.view === "portfolio" || intent.view === "paper" || intent.view === "account") && authToken) {
          setLoadingMsg(`Loading user-isolated ${intent.view} ledger · ${nowIst}`);
          const [pf, ord, wl, al, bc] = await Promise.all([
            atlasApi.portfolio(authToken),
            atlasApi.paperOrders(authToken),
            atlasApi.watchlist(authToken),
            atlasApi.alerts(authToken),
            atlasApi.brokerCredentials(authToken),
          ]);
          if (!cancelled) {
            setPortfolioData(pf);
            setPaperOrders(ord);
            setWatchlist(wl);
            setAlerts(al);
            setBrokerCreds(bc);
          }
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : "Failed to load canvas data");
      } finally {
        if (!cancelled) setLoadingMsg(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [intent, timeframe, providerName, radarLogic, minRsi, minRs, stratPreset, btStrategy, authToken, aiLang]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res =
        authMode === "register"
          ? await atlasApi.register(authEmail, authName || "ATLAS Researcher", authPass)
          : await atlasApi.login(authEmail, authPass);
      setAuthToken(res.accessToken);
      setCurrentUser(res.user);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("atlas_access_token", res.accessToken);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed");
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setPortfolioData(null);
    setWatchlist([]);
    setAlerts([]);
    setBrokerCreds([]);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("atlas_access_token");
    }
  };

  const payoffOption = useMemo(() => {
    if (!stratResult) return null;
    return {
      tooltip: { trigger: "axis" as const },
      grid: { left: 54, right: 24, top: 20, bottom: 32 },
      xAxis: {
        type: "category" as const,
        data: stratResult.payoffCurve.map((p) => p.spot.toFixed(0)),
        axisLine: { lineStyle: { color: "#B9D9CC" } },
      },
      yAxis: {
        type: "value" as const,
        axisLine: { lineStyle: { color: "#B9D9CC" } },
        splitLine: { lineStyle: { color: "rgba(185,217,204,0.3)" } },
      },
      series: [
        {
          type: "line" as const,
          data: stratResult.payoffCurve.map((p) => p.pnl),
          smooth: true,
          lineStyle: { color: "#398B78", width: 2 },
          itemStyle: { color: "#398B78" },
          areaStyle: { color: "rgba(57, 139, 120, 0.12)" },
        },
      ],
    };
  }, [stratResult]);

  const backtestOption = useMemo(() => {
    if (!btResult) return null;
    return {
      tooltip: { trigger: "axis" as const },
      grid: { left: 68, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: "category" as const,
        data: btResult.equityCurve.map((p) => p.timestamp.slice(0, 10)),
        axisLine: { lineStyle: { color: "#B9D9CC" } },
      },
      yAxis: {
        type: "value" as const,
        scale: true,
        axisLine: { lineStyle: { color: "#B9D9CC" } },
        splitLine: { lineStyle: { color: "rgba(185,217,204,0.3)" } },
      },
      series: [
        {
          type: "line" as const,
          data: btResult.equityCurve.map((p) => p.equity),
          showSymbol: false,
          lineStyle: { color: "#398B78", width: 2 },
          areaStyle: { color: "rgba(57, 139, 120, 0.10)" },
        },
      ],
    };
  }, [btResult]);

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
        paddingBottom: "110px",
        overflowX: "hidden",
      }}
    >
      {/* Contextual Peer Ribbon (auto-hides when idle) */}
      <TheRibbon
        peers={peers}
        onSelectInstrument={(id, sym) => dispatchIntent({ view: "instrument", instrumentId: id, label: sym })}
      />

      {/* Ambient Top Bar: Logo + Context Strata (no persistent nav tabs!) */}
      <div className="max-w-6xl mx-auto px-6 pt-5 pb-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="cursor-pointer bg-transparent border-0 p-0"
            title="Return to ATLAS Scroll Narrative"
          >
            <AtlasLogo variant="wordmark" size={20} />
          </button>
          <ContextStrata history={strata} onRecall={dispatchIntent} />
        </div>

        {/* Depth Mode + Provider Policy + Account */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center rounded-full p-0.5" style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }} role="group" aria-label="Experience depth mode">
            {(["explore", "analyse", "professional"] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`mode-${m}`}
                onClick={() => setDepthMode(m)}
                className="px-2.5 py-0.5 rounded-full cursor-pointer capitalize"
                style={{
                  backgroundColor: depthMode === m ? "var(--accent)" : "transparent",
                  color: depthMode === m ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <span style={{ color: "var(--text-secondary)" }}>Source:</span>
            {(["csv", "public", "synthetic"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProviderName(p)}
                className="px-2.5 py-1 rounded-full cursor-pointer"
                style={{
                  backgroundColor: providerName === p ? "var(--bg-soft)" : "transparent",
                  border: "1px solid var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                {p === "csv" ? "CSV Archive" : p === "public" ? "Public Delayed" : "Synthetic (Sim)"}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="account-pill"
            onClick={() => dispatchIntent({ view: "account", instrumentId: currentInstrumentId, label: currentUser ? currentUser.fullName : "Account" })}
            className="px-3 py-1 rounded-full cursor-pointer"
            style={{
              backgroundColor: currentUser ? "var(--bg-soft)" : "var(--bg-secondary)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
            }}
          >
            {currentUser ? `${currentUser.fullName.split(" ")[0]} · Account` : "Sign in"}
          </button>
        </div>
      </div>

      {/* Main Spatial Canvas */}
      <main
        className="max-w-6xl mx-auto px-6 pt-4"
        style={{ transition: "opacity var(--dur-standard) var(--ease-atlas)" }}
      >
        {loadingMsg && (
          <div className="mb-4">
            <NarrativeLoader message={loadingMsg} />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 px-4 py-3 rounded text-sm"
            style={{
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--negative)",
              color: "var(--text-primary)",
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* VIEW 1: INSTRUMENT CANVAS */}
        {intent.view === "instrument" && quote && (
          <section data-testid="canvas-instrument">
            <div className="flex flex-wrap items-end justify-between gap-6 pb-5" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <span style={{ fontSize: "13px", letterSpacing: "0.08em", color: "var(--text-secondary)" }}>
                    {quote.exchange} · {quote.instrumentId}
                  </span>
                  <FreshnessBadge
                    dataType={quote.dataType}
                    freshness={quote.freshness}
                    source={quote.source}
                    timestamp={quote.timestamp}
                  />
                </div>
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <h1 className="font-editorial m-0" style={{ fontSize: "clamp(26px, 4vw, 42px)", fontWeight: 400 }}>
                    {quote.instrumentId.split(":").pop()}
                  </h1>
                  <span data-testid="instrument-price" data-numeric="true" className="tabular-nums text-2xl sm:text-3xl font-semibold">
                    {quote.currency === "USD" ? `$${quote.payload.lastPrice.toFixed(2)}` : formatINR(quote.payload.lastPrice)}
                  </span>
                  <span
                    data-numeric="true"
                    className="tabular-nums text-base font-medium"
                    style={{ color: quote.payload.changePercent >= 0 ? "var(--positive)" : "var(--negative)" }}
                  >
                    {formatPercentChange(quote.payload.changePercent)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {depthMode === "professional" && (
                  <>
                    {(["candlestick", "heikin_ashi", "line", "area"] as const).map((ct) => (
                      <button
                        key={ct}
                        type="button"
                        onClick={() => setChartType(ct)}
                        className="px-2.5 py-1 rounded-full cursor-pointer"
                        style={{
                          backgroundColor: chartType === ct ? "var(--text-primary)" : "transparent",
                          color: chartType === ct ? "#FFFFFF" : "var(--text-primary)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        {ct === "heikin_ashi" ? "Heikin-Ashi" : ct.charAt(0).toUpperCase() + ct.slice(1)}
                      </button>
                    ))}
                    <input
                      type="number"
                      placeholder="Level ₹"
                      value={supportLevel}
                      onChange={(e) => setSupportLevel(e.target.value)}
                      className="w-24 px-2.5 py-1 rounded-full tabular-nums"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                      aria-label="Horizontal support or resistance level"
                    />
                  </>
                )}

                {depthMode !== "explore" && (["1d", "5m"] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: timeframe === tf ? "var(--accent)" : "var(--bg-secondary)",
                      color: timeframe === tf ? "#FFFFFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {tf.toUpperCase()}
                  </button>
                ))}
                {depthMode !== "explore" && (
                  [
                    ["ema20", "EMA 20"],
                    ["ema50", "EMA 50"],
                    ["bb", "Bollinger"],
                    ["supertrend", "Supertrend"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setOverlayFlags((f) => ({ ...f, [k]: !f[k] }))}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: overlayFlags[k] ? "var(--bg-soft)" : "transparent",
                      border: "1px solid var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
                {authToken && (
                  <button
                    type="button"
                    onClick={async () => {
                      await atlasApi.addWatchlist(authToken, quote.instrumentId);
                      setWatchlist(await atlasApi.watchlist(authToken));
                    }}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{ backgroundColor: "var(--bg-soft)", border: "1px solid var(--border)" }}
                  >
                    + Watchlist
                  </button>
                )}
              </div>
            </div>

            {depthMode === "explore" && (
              <div
                data-testid="explore-guide"
                className="mt-4 px-4 py-3 rounded-lg text-sm"
                style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
              >
                <strong>Explore Guide:</strong>{" "}
                {quote.instrumentId.split(":").pop()} is currently trading at{" "}
                <span className="tabular-nums font-medium">{formatINR(quote.payload.lastPrice)}</span> (
                {formatPercentChange(quote.payload.changePercent)} vs previous close) sourced as{" "}
                <strong>{quote.dataType}</strong>.{" "}
                {indicators.rsi14?.ready &&
                  `RSI(14) is ${Number(indicators.rsi14.latest).toFixed(1)} — ${
                    Number(indicators.rsi14.latest) > 65
                      ? "elevated upward momentum"
                      : Number(indicators.rsi14.latest) < 35
                        ? "oversold pressure zone"
                        : "balanced neutral momentum"
                  }.`}
              </div>
            )}

            <div className="py-4">
              <AtlasChart
                candles={candles}
                chartType={depthMode === "explore" ? "area" : chartType}
                ema20={depthMode !== "explore" && overlayFlags.ema20 ? indicators.ema20 : null}
                ema50={depthMode !== "explore" && overlayFlags.ema50 ? indicators.ema50 : null}
                bbUpper={depthMode !== "explore" && overlayFlags.bb ? (indicators.bollinger?.extra?.upper as (number | null)[]) : null}
                bbLower={depthMode !== "explore" && overlayFlags.bb ? (indicators.bollinger?.extra?.lower as (number | null)[]) : null}
                supertrend={depthMode !== "explore" && overlayFlags.supertrend ? indicators.supertrend?.values : null}
                supportLevel={supportLevel ? Number(supportLevel) : null}
                height={420}
              />
            </div>

            {/* Typographic Quantitative Indicator Strip */}
            <div
              className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 py-4"
              style={{ borderTop: "1px solid var(--border)", fontSize: "13px" }}
              data-testid="indicator-strip"
            >
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>RSI(14)</div>
                <div className="tabular-nums font-semibold">
                  {indicators.rsi14?.ready ? Number(indicators.rsi14.latest).toFixed(2) : "Insufficient"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>MACD(12,26,9)</div>
                <div className="tabular-nums font-semibold">
                  {indicators.macd?.ready
                    ? Number((indicators.macd.latest as Record<string, number>).macd).toFixed(2)
                    : "Insufficient"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>ATR(14)</div>
                <div className="tabular-nums font-semibold">
                  {indicators.atr14?.ready ? Number(indicators.atr14.latest).toFixed(2) : "Insufficient"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>ADX(14)</div>
                <div className="tabular-nums font-semibold">
                  {indicators.adx14?.ready
                    ? Number((indicators.adx14.latest as Record<string, number>).adx).toFixed(2)
                    : "Insufficient"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>Stochastic %K</div>
                <div className="tabular-nums font-semibold">
                  {indicators.stochastic?.ready
                    ? Number((indicators.stochastic.latest as Record<string, number>).k).toFixed(1)
                    : "Insufficient"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>VWAP</div>
                <div className="tabular-nums font-semibold" title={indicators.vwap?.insufficientReason || ""}>
                  {indicators.vwap?.ready ? formatINR(Number(indicators.vwap.latest)) : "N/A (0 vol)"}
                </div>
              </div>
              <div>
                <div style={{ color: "var(--text-secondary)", fontSize: "12px" }}>Data Quality</div>
                <div className="tabular-nums font-semibold">
                  {qualityReport ? `${qualityReport.quality} (${qualityReport.validRecords}/${qualityReport.totalRecords})` : "—"}
                </div>
              </div>
            </div>

            <DepthLayer chain={chain} />
          </section>
        )}

        {/* VIEW 2: MARKET INTELLIGENCE & BREADTH */}
        {intent.view === "breadth" && intel && (
          <section data-testid="canvas-breadth" className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">Market Intelligence & Breadth</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {intel.breadth.methodology} · As of {formatIST(intel.asOfIst)}
                </p>
              </div>
              <FreshnessBadge dataType={intel.dataType} freshness={intel.freshness} source={intel.source} timestamp={intel.asOfUtc} />
            </div>

            <div className="flex flex-wrap gap-8 tabular-nums">
              <div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>ADVANCES / DECLINES</div>
                <div className="text-2xl font-semibold">
                  <span style={{ color: "var(--positive)" }}>{intel.breadth.advances}</span>
                  {" / "}
                  <span style={{ color: "var(--negative)" }}>{intel.breadth.declines}</span>
                </div>
              </div>
              <div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>INDIA VIX / 20D REALISED</div>
                <div className="text-2xl font-semibold">
                  {intel.volatility.indiaVix ?? "—"} / {intel.volatility.realisedVol20d}%
                </div>
              </div>
              <div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>TOP-10 WEIGHT ESTIMATE</div>
                <div className="text-2xl font-semibold">{intel.concentration.top10WeightEstimatePct}%</div>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold mb-3">11 NIFTY Sectoral Indices (Relative Strength vs NIFTY 50)</h2>
              <div className="divide-y" style={{ borderTop: "1px solid var(--border)", borderBottom: "1px solid var(--border)", borderColor: "var(--border)" }}>
                {intel.sectors.map((s) => {
                  const pos = s.changePercent >= 0;
                  const barPct = Math.round(s.rsScore * 100);
                  return (
                    <button
                      key={s.instrumentId}
                      type="button"
                      onClick={() => dispatchIntent({ view: "instrument", instrumentId: s.instrumentId, label: s.name })}
                      className="w-full text-left py-2.5 px-2 grid items-center gap-4 cursor-pointer hover:opacity-85 transition-opacity bg-transparent border-0"
                      style={{ gridTemplateColumns: "minmax(150px, 1.4fr) 1fr 90px 90px" }}
                    >
                      <span className="text-sm font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {s.name}
                      </span>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-secondary)" }}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: pos ? "var(--positive)" : "var(--negative)",
                            opacity: 0.7,
                          }}
                        />
                      </div>
                      <span className="tabular-nums text-right text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                        {formatIndianGrouping(s.close)}
                      </span>
                      <span
                        className="tabular-nums text-right text-xs font-medium"
                        style={{ color: pos ? "var(--positive)" : "var(--negative)" }}
                      >
                        {formatPercentChange(s.changePercent)} ({formatPercentChange(s.relativeStrength)} RS)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4" style={{ borderTop: "1px solid var(--border)" }}>
              <h2 className="text-sm font-semibold mb-2">Global Context (Context Only — Not Causation)</h2>
              <div className="flex flex-wrap gap-8 tabular-nums">
                {intel.globalContext.map((g) => (
                  <div key={g.instrumentId}>
                    <div className="text-xs" style={{ color: "var(--text-secondary)" }}>{g.name}</div>
                    <div className="text-base font-semibold">
                      {g.currency === "USD" ? `$${g.close.toFixed(2)}` : formatINR(g.close)}{" "}
                      <span style={{ color: g.changePercent >= 0 ? "var(--positive)" : "var(--negative)", fontSize: "13px" }}>
                        {formatPercentChange(g.changePercent)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* VIEW 3: OPPORTUNITY RADAR */}
        {intent.view === "radar" && (
          <section data-testid="canvas-radar" className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">Opportunity Radar</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  Nested quantitative screening with supporting evidence and invalidation criteria. Never a probability guarantee.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <select
                  aria-label="Condition logic"
                  value={radarLogic}
                  onChange={(e) => setRadarLogic(e.target.value as "AND" | "OR")}
                  className="px-2.5 py-1.5 rounded"
                  style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                >
                  <option value="OR">Match ANY (OR)</option>
                  <option value="AND">Match ALL (AND)</option>
                </select>
                <label className="flex items-center gap-1.5">
                  RSI ≥
                  <input
                    type="number"
                    value={minRsi}
                    onChange={(e) => setMinRsi(Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded tabular-nums"
                    style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  20D RS ≥
                  <input
                    type="number"
                    value={minRs}
                    onChange={(e) => setMinRs(Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded tabular-nums"
                    style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                  />
                </label>
              </div>
            </div>

            <div className="divide-y" style={{ borderColor: "var(--border)" }}>
              {radarHits.map((hit) => (
                <div key={hit.instrumentId} className="py-4 flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => dispatchIntent({ view: "instrument", instrumentId: hit.instrumentId, label: hit.symbol })}
                        className="text-base font-semibold underline cursor-pointer bg-transparent border-0 p-0"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {hit.symbol} · {hit.name}
                      </button>
                      <FreshnessBadge dataType={hit.dataType} freshness={hit.dataFreshness} />
                    </div>
                    <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                      <strong>Evidence:</strong> {hit.supportingEvidence.join(" · ")}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                      <strong>Risk:</strong> {hit.potentialRisk} · <strong>Invalidation:</strong> {hit.invalidationCondition}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-lg font-semibold">{formatINR(hit.lastPrice)}</div>
                    <div style={{ color: hit.changePercent >= 0 ? "var(--positive)" : "var(--negative)", fontSize: "13px" }}>
                      {formatPercentChange(hit.changePercent)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* VIEW 4: DERIVATIVES & STRATEGY BUILDER */}
        {intent.view === "derivatives" && chain && (
          <section data-testid="canvas-derivatives" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">Derivatives & Strategy Payoff</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {chain.methodologyNote} {chain.ivPercentileNote}
                </p>
              </div>
              <FreshnessBadge dataType={chain.dataType} freshness={chain.freshness} source={chain.source} timestamp={chain.timestampIst} />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>Preset Strategy:</span>
              {(
                [
                  ["bull_call", "Bull Call Spread"],
                  ["iron_condor", "Iron Condor"],
                  ["straddle", "Long Straddle"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStratPreset(k)}
                  className="px-3 py-1 rounded-full cursor-pointer"
                  style={{
                    backgroundColor: stratPreset === k ? "var(--accent)" : "var(--bg-secondary)",
                    color: stratPreset === k ? "#FFFFFF" : "var(--text-primary)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                data-testid="load-sample-options-csv"
                onClick={async () => {
                  const imported = await atlasApi.loadSampleOptionChain();
                  setChain(imported);
                }}
                className="px-3 py-1 rounded-full cursor-pointer"
                style={{ backgroundColor: "var(--bg-soft)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              >
                Load Sample Option Chain CSV
              </button>
              <label
                className="px-3 py-1 rounded-full cursor-pointer"
                style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              >
                Upload Option CSV
                <input
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setChain(await atlasApi.importOptionChainCsv(f));
                  }}
                />
              </label>
            </div>

            {stratResult && payoffOption && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-8 tabular-nums text-sm">
                  <div>
                    <span style={{ color: "var(--text-secondary)" }}>Max Profit: </span>
                    <strong>{stratResult.unlimitedProfit ? "Unlimited" : formatINR(stratResult.maxProfit || 0)}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-secondary)" }}>Max Loss: </span>
                    <strong style={{ color: "var(--negative)" }}>
                      {stratResult.unlimitedLoss ? "Unlimited" : formatINR(stratResult.maxLoss || 0)}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-secondary)" }}>Breakevens: </span>
                    <strong>{stratResult.breakevens.map((b) => formatIndianGrouping(b, 0)).join(", ") || "—"}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-secondary)" }}>Net Δ / Θ / ν: </span>
                    <strong>
                      {stratResult.netGreeks.delta} / {stratResult.netGreeks.theta} / {stratResult.netGreeks.vega}
                    </strong>
                  </div>
                </div>
                <AtlasEChart option={payoffOption} height={260} ariaLabel="Option strategy expiry payoff curve" />
              </div>
            )}

            <DepthLayer chain={chain} />
          </section>
        )}

        {/* VIEW 5: COMPANY INTELLIGENCE */}
        {intent.view === "company" && (
          <section data-testid="canvas-company" className="space-y-6">
            <div className="pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <h1 className="font-editorial text-3xl m-0">Company Intelligence · {currentInstrumentId.split(":").pop()}</h1>
              {companyStatus && (
                <p className="text-sm mt-2" style={{ color: "var(--text-secondary)" }}>
                  <strong>Status: {companyStatus.status}.</strong> {companyStatus.message}
                </p>
              )}
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>Statement Basis (strictly separated):</span>
                {(["CONSOLIDATED", "STANDALONE"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setCompBasis(b)}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: compBasis === b ? "var(--accent)" : "var(--bg-secondary)",
                      color: compBasis === b ? "#FFFFFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {b}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="load-sample-fundamentals-csv"
                  onClick={async () => {
                    const res = await atlasApi.loadSampleFundamentals();
                    setImportedStatements(res.records);
                    const match = res.records.find((r) => r.basis === compBasis) || res.records[0];
                    if (match) setCompRatios(match.ratios);
                  }}
                  className="px-3 py-1 rounded-full cursor-pointer"
                  style={{ backgroundColor: "var(--bg-soft)", border: "1px solid var(--border)" }}
                >
                  Load Sample Fundamentals CSV
                </button>
                <label
                  className="px-3 py-1 rounded-full cursor-pointer"
                  style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  Upload Fundamentals CSV
                  <input
                    type="file"
                    accept=".csv"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const res = await atlasApi.importFundamentalsCsv(f);
                        setImportedStatements(res.records);
                        const match = res.records.find((r) => r.basis === compBasis) || res.records[0];
                        if (match) setCompRatios(match.ratios);
                      }
                    }}
                  />
                </label>
              </div>
              {importedStatements.length > 0 && (
                <div className="space-y-3" data-testid="imported-fundamentals-view">
                  {importedStatements
                    .filter((s) => s.basis === compBasis)
                    .map((s, i) => (
                      <div key={i} className="space-y-2">
                        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
                          <FreshnessBadge dataType="HISTORICAL" freshness="FRESH" source={s.source} />
                          <span>{s.instrumentId} · {s.basis} · {s.period} · Published {s.publishedDate}</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-2 tabular-nums text-sm">
                          {Object.entries(s.ratios).map(([k, v]) => (
                            <div key={k} className="p-3 rounded" style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}>
                              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>{k}</div>
                              <div className="text-base font-semibold mt-0.5">{v ?? "—"}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              )}
              {importedStatements.length === 0 && compRatios && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 tabular-nums text-sm">
                  {Object.entries(compRatios).map(([k, v]) => (
                    <div key={k} className="p-3 rounded" style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}>
                      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>{k}</div>
                      <div className="text-base font-semibold mt-0.5">{v ?? "—"}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* VIEW 6 & 7: PORTFOLIO & PAPER TRADING DESK */}
        {(intent.view === "portfolio" || intent.view === "paper") && (
          <section data-testid="canvas-portfolio" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">
                  {intent.view === "paper" ? "Paper Trading Desk" : "Portfolio & Risk Intelligence"}
                </h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  Strict per-user isolation · {intent.view === "paper" ? "SIMULATED fills only — live execution out of scope" : "Argon2id + JWT authenticated ledger"}
                </p>
              </div>
              {intent.view === "paper" && <FreshnessBadge dataType="SIMULATED" freshness="FRESH" source="Paper Desk Engine" />}
            </div>

            {!authToken ? (
              <form onSubmit={handleAuthSubmit} className="max-w-md space-y-3">
                <div className="flex gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setAuthMode("login")}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: authMode === "login" ? "var(--accent)" : "var(--bg-secondary)",
                      color: authMode === "login" ? "#FFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode("register")}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: authMode === "register" ? "var(--accent)" : "var(--bg-secondary)",
                      color: authMode === "register" ? "#FFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    Create Isolated Account
                  </button>
                </div>
                {authMode === "register" && (
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full px-3 py-2 rounded text-sm"
                    style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                  />
                )}
                <input
                  type="email"
                  required
                  placeholder="Email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded text-sm"
                  style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars)"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  className="w-full px-3 py-2 rounded text-sm"
                  style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full text-sm cursor-pointer"
                  style={{ backgroundColor: "var(--accent)", color: "#FFFFFF", border: "none" }}
                >
                  {authMode === "register" ? "Register & Open Portfolio" : "Sign In"}
                </button>
              </form>
            ) : (
              <div className="space-y-6">
                {portfolioData && (
                  <div className="flex flex-wrap gap-8 tabular-nums">
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>TOTAL EQUITY</div>
                      <div className="text-2xl font-semibold">{formatCompactINR(Number(portfolioData.totalEquityInr))}</div>
                    </div>
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>UNREALISED P&L</div>
                      <div className="text-2xl font-semibold">{formatINR(Number(portfolioData.unrealisedPnl))}</div>
                    </div>
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>HHI CONCENTRATION</div>
                      <div className="text-2xl font-semibold">
                        {String(portfolioData.concentrationHhi)} ({String(portfolioData.concentrationLabel)})
                      </div>
                    </div>
                  </div>
                )}

                {intent.view === "portfolio" ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <input
                      value={newHoldSym}
                      onChange={(e) => setNewHoldSym(e.target.value)}
                      placeholder="NSE:EQ:RELIANCE"
                      className="px-3 py-1.5 rounded"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <input
                      type="number"
                      value={newHoldQty}
                      onChange={(e) => setNewHoldQty(e.target.value)}
                      placeholder="Qty"
                      className="w-24 px-3 py-1.5 rounded tabular-nums"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <input
                      type="number"
                      value={newHoldAvg}
                      onChange={(e) => setNewHoldAvg(e.target.value)}
                      placeholder="Avg ₹"
                      className="w-28 px-3 py-1.5 rounded tabular-nums"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await atlasApi.addHolding(authToken, {
                          instrumentId: newHoldSym,
                          quantity: Number(newHoldQty),
                          averagePrice: Number(newHoldAvg),
                        });
                        setPortfolioData(await atlasApi.portfolio(authToken));
                      }}
                      className="px-4 py-1.5 rounded-full cursor-pointer"
                      style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
                    >
                      Add Holding
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <select
                        value={paperSide}
                        onChange={(e) => setPaperSide(e.target.value as "BUY" | "SELL")}
                        className="px-2.5 py-1.5 rounded"
                        style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                      >
                        <option value="BUY">BUY (SIM)</option>
                        <option value="SELL">SELL (SIM)</option>
                      </select>
                      <select
                        value={paperType}
                        onChange={(e) => setPaperType(e.target.value as "MARKET" | "LIMIT" | "STOP_LOSS")}
                        className="px-2.5 py-1.5 rounded"
                        style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                      >
                        <option value="MARKET">MARKET</option>
                        <option value="LIMIT">LIMIT</option>
                        <option value="STOP_LOSS">STOP_LOSS</option>
                      </select>
                      <input
                        type="number"
                        value={paperQty}
                        onChange={(e) => setPaperQty(e.target.value)}
                        className="w-20 px-2.5 py-1.5 rounded tabular-nums"
                        style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                      />
                      {paperType !== "MARKET" && (
                        <input
                          type="number"
                          value={paperLimit}
                          onChange={(e) => setPaperLimit(e.target.value)}
                          placeholder="Trigger ₹"
                          className="w-28 px-2.5 py-1.5 rounded tabular-nums"
                          style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await atlasApi.placePaperOrder(authToken, {
                            instrumentId: currentInstrumentId,
                            side: paperSide,
                            orderType: paperType,
                            quantity: Number(paperQty),
                            limitPrice: paperType === "LIMIT" ? Number(paperLimit) : 0,
                            stopPrice: paperType === "STOP_LOSS" ? Number(paperLimit) : 0,
                          });
                          setPaperOrders(await atlasApi.paperOrders(authToken));
                        }}
                        className="px-4 py-1.5 rounded-full cursor-pointer"
                        style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
                      >
                        Place Simulated Order ({currentInstrumentId.split(":").pop()})
                      </button>
                    </div>
                    <div className="divide-y text-xs" style={{ borderColor: "var(--border)" }}>
                      {paperOrders.map((o) => (
                        <div key={String(o.id)} className="py-2 flex justify-between tabular-nums">
                          <span>
                            <strong>{String(o.side)}</strong> {String(o.quantity)} {String(o.instrumentId)} · {String(o.orderType)}
                          </span>
                          <span>
                            {String(o.status)} {Number(o.fillPrice) > 0 ? `@ ${formatINR(Number(o.fillPrice))}` : ""} · SIMULATED
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* VIEW 8: RESEARCH LAB BACKTESTER */}
        {intent.view === "research" && (
          <section data-testid="canvas-research" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">Research Lab · {currentInstrumentId.split(":").pop()}</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {btResult?.executionModel || "Causal bar-by-bar execution engine (signal at t close, fill at t+1 open)."}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {(
                  [
                    ["ema_crossover", "EMA 20/50"],
                    ["rsi_mean_reversion", "RSI(14) Mean Reversion"],
                    ["breakout_20", "20D Breakout"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setBtStrategy(k)}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: btStrategy === k ? "var(--accent)" : "var(--bg-secondary)",
                      color: btStrategy === k ? "#FFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {btResult && backtestOption && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap gap-8 tabular-nums text-sm">
                    <div>Total Return: <strong>{formatPercentChange(btResult.metrics.totalReturnPct)}</strong></div>
                    <div>Max DD: <strong style={{ color: "var(--negative)" }}>{btResult.metrics.maxDrawdownPct}%</strong></div>
                    <div>Sharpe (Rf={btResult.riskFreeRatePct}%): <strong>{btResult.metrics.sharpeRatio}</strong></div>
                    <div>Sortino: <strong>{btResult.metrics.sortinoRatio}</strong></div>
                    <div>Win Rate: <strong>{btResult.metrics.winRatePct}% ({btResult.metrics.totalTrades} trades)</strong></div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const header = "entryTime,exitTime,side,entryPrice,exitPrice,returnPct,holdingBars\n";
                      const rows = btResult.trades
                        .map((t) => `${t.entryTime},${t.exitTime},${t.side},${t.entryPrice},${t.exitPrice},${t.returnPct},${t.holdingBars}`)
                        .join("\n");
                      const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `atlas_backtest_${btResult.strategyName}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1 rounded-full text-xs cursor-pointer"
                    style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                  >
                    Export Trades CSV
                  </button>
                </div>
                <AtlasEChart option={backtestOption} height={280} ariaLabel="Backtest equity curve" />

                {/* Causal Market Replay (zero future candle leakage) */}
                {replayAllCandles.length > 0 && (
                  <div className="pt-5 space-y-3" style={{ borderTop: "1px solid var(--border)" }} data-testid="market-replay">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold m-0">Causal Market Replay</h2>
                        <p className="text-xs m-0" style={{ color: "var(--text-secondary)" }}>
                          Showing bars 1..{replayCursor} of {replayAllCandles.length} · Future candles strictly hidden
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setReplayCursor((c) => Math.min(replayAllCandles.length, c + 1))}
                          className="px-3 py-1 rounded-full cursor-pointer"
                          style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
                        >
                          Step +1 Bar
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplayCursor((c) => Math.min(replayAllCandles.length, c + 5))}
                          className="px-3 py-1 rounded-full cursor-pointer"
                          style={{ backgroundColor: "var(--bg-soft)", border: "1px solid var(--border)" }}
                        >
                          Step +5 Bars
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplayCursor(Math.min(30, replayAllCandles.length))}
                          className="px-3 py-1 rounded-full cursor-pointer"
                          style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                    <AtlasChart candles={replayAllCandles.slice(0, replayCursor)} height={260} />
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* VIEW 10: ACCOUNT, WATCHLIST, ALERTS & BROKER CONNECTIONS */}
        {intent.view === "account" && (
          <section data-testid="canvas-account" className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">Account, Watchlist, Alerts & Broker Vault</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  Argon2id + JWT authentication · Per-user isolated watchlists & alerts · Fernet-encrypted private broker keys
                </p>
              </div>
              {currentUser && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3.5 py-1.5 rounded-full text-xs cursor-pointer"
                  style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  Sign Out ({currentUser.email})
                </button>
              )}
            </div>

            {!authToken ? (
              <form onSubmit={handleAuthSubmit} className="max-w-md space-y-3" data-testid="account-auth-form">
                <div className="flex gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setAuthMode("login")}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: authMode === "login" ? "var(--accent)" : "var(--bg-secondary)",
                      color: authMode === "login" ? "#FFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode("register")}
                    className="px-3 py-1 rounded-full cursor-pointer"
                    style={{
                      backgroundColor: authMode === "register" ? "var(--accent)" : "var(--bg-secondary)",
                      color: authMode === "register" ? "#FFF" : "var(--text-primary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    Create Account
                  </button>
                </div>
                {authMode === "register" && (
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full px-3 py-2 rounded text-sm"
                    style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                  />
                )}
                <input
                  type="email"
                  required
                  placeholder="Email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded text-sm"
                  style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8 chars)"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  className="w-full px-3 py-2 rounded text-sm"
                  style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full text-sm cursor-pointer"
                  style={{ backgroundColor: "var(--accent)", color: "#FFFFFF", border: "none" }}
                >
                  {authMode === "register" ? "Create Isolated Account" : "Sign In"}
                </button>
              </form>
            ) : (
              <div className="space-y-8">
                {/* Watchlist */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-semibold m-0">Persistent Watchlist</h2>
                    <button
                      type="button"
                      onClick={async () => {
                        await atlasApi.addWatchlist(authToken, currentInstrumentId);
                        setWatchlist(await atlasApi.watchlist(authToken));
                      }}
                      className="px-3 py-1 rounded-full text-xs cursor-pointer"
                      style={{ backgroundColor: "var(--bg-soft)", border: "1px solid var(--border)" }}
                    >
                      + Add {currentInstrumentId.split(":").pop()}
                    </button>
                  </div>
                  <div className="divide-y text-sm" style={{ borderColor: "var(--border)" }}>
                    {watchlist.length === 0 ? (
                      <p className="text-xs py-2" style={{ color: "var(--text-secondary)" }}>No instruments pinned yet.</p>
                    ) : (
                      watchlist.map((w) => (
                        <div key={w.id} className="py-2 flex items-center justify-between gap-4">
                          <button
                            type="button"
                            onClick={() => dispatchIntent({ view: "instrument", instrumentId: w.instrumentId, label: w.instrumentId.split(":").pop() || w.instrumentId })}
                            className="font-medium underline cursor-pointer bg-transparent border-0 p-0"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {w.instrumentId}
                          </button>
                          <div className="flex items-center gap-4 tabular-nums text-xs">
                            {w.quote && <span>{formatINR(w.quote.lastPrice)} ({formatPercentChange(w.quote.changePercent)}) · {w.quote.dataType}</span>}
                            <button
                              type="button"
                              onClick={async () => {
                                await atlasApi.deleteWatchlist(authToken, w.id);
                                setWatchlist(await atlasApi.watchlist(authToken));
                              }}
                              className="cursor-pointer underline bg-transparent border-0 p-0"
                              style={{ color: "var(--negative)" }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Price Alerts */}
                <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                  <h2 className="text-base font-semibold m-0">Price Alerts</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span>{currentInstrumentId.split(":").pop()}</span>
                    <select
                      value={alertCond}
                      onChange={(e) => setAlertCond(e.target.value as "ABOVE" | "BELOW")}
                      className="px-2.5 py-1.5 rounded"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    >
                      <option value="ABOVE">ABOVE</option>
                      <option value="BELOW">BELOW</option>
                    </select>
                    <input
                      type="number"
                      placeholder="Target ₹"
                      value={alertTarget}
                      onChange={(e) => setAlertTarget(e.target.value)}
                      className="w-28 px-2.5 py-1.5 rounded tabular-nums"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!alertTarget) return;
                        await atlasApi.createAlert(authToken, currentInstrumentId, alertCond, Number(alertTarget));
                        setAlertTarget("");
                        setAlerts(await atlasApi.alerts(authToken));
                      }}
                      className="px-3.5 py-1.5 rounded-full cursor-pointer"
                      style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
                    >
                      Create Alert
                    </button>
                  </div>
                  <div className="divide-y text-xs" style={{ borderColor: "var(--border)" }}>
                    {alerts.map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between tabular-nums">
                        <span>
                          {a.instrumentId} {a.condition} {formatINR(a.targetPrice)} ({a.dataType})
                        </span>
                        <div className="flex items-center gap-3">
                          <span style={{ color: a.triggered ? "var(--positive)" : "var(--text-secondary)" }}>
                            {a.triggered ? "TRIGGERED" : "ARMED"}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await atlasApi.deleteAlert(authToken, a.id);
                              setAlerts(await atlasApi.alerts(authToken));
                            }}
                            className="underline cursor-pointer bg-transparent border-0 p-0"
                            style={{ color: "var(--negative)" }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Private Broker Connection Vault */}
                <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
                  <div>
                    <h2 className="text-base font-semibold m-0">Private Broker Connections (Read-Only / Own-Account Vault)</h2>
                    <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                      ATLAS never requests your broker password or OTP. Attach an official OAuth API Key & Access Token scoped strictly to your own account (`PRIVATE_USE_ONLY`). Stored encrypted at rest with Fernet AES-HMAC.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={brokerName}
                      onChange={(e) => setBrokerName(e.target.value)}
                      className="px-2.5 py-1.5 rounded"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    >
                      <option value="zerodha">Zerodha Kite Connect</option>
                      <option value="upstox">Upstox API</option>
                      <option value="angel_one">Angel One SmartAPI</option>
                      <option value="fyers">FYERS API v3</option>
                      <option value="groww">Groww Trade API</option>
                      <option value="dhan">DhanHQ</option>
                      <option value="kotak_neo">Kotak Neo</option>
                      <option value="shoonya">Finvasia Shoonya</option>
                    </select>
                    <input
                      placeholder="API Key"
                      value={brokerApiKey}
                      onChange={(e) => setBrokerApiKey(e.target.value)}
                      className="px-3 py-1.5 rounded"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <input
                      type="password"
                      placeholder="OAuth Access Token"
                      value={brokerToken}
                      onChange={(e) => setBrokerToken(e.target.value)}
                      className="px-3 py-1.5 rounded"
                      style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
                    />
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={brokerConfirmed} onChange={(e) => setBrokerConfirmed(e.target.checked)} />
                      Confirm private single-user use
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!brokerApiKey || !brokerToken) return;
                        await atlasApi.addBrokerCredential(authToken, {
                          brokerName,
                          label: "Personal OAuth Token",
                          apiKey: brokerApiKey,
                          accessToken: brokerToken,
                          privateUseConfirmed: brokerConfirmed,
                        });
                        setBrokerApiKey("");
                        setBrokerToken("");
                        setBrokerCreds(await atlasApi.brokerCredentials(authToken));
                      }}
                      className="px-3.5 py-1.5 rounded-full cursor-pointer"
                      style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
                    >
                      Save Encrypted Token
                    </button>
                  </div>
                  <div className="divide-y text-xs" style={{ borderColor: "var(--border)" }}>
                    {brokerCreds.map((c) => (
                      <div key={c.id} className="py-2 flex items-center justify-between">
                        <span>
                          <strong>{c.brokerName.toUpperCase()}</strong> · Key {c.maskedKey} · {c.policy}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await atlasApi.deleteBrokerCredential(authToken, c.id);
                            setBrokerCreds(await atlasApi.brokerCredentials(authToken));
                          }}
                          className="underline cursor-pointer bg-transparent border-0 p-0"
                          style={{ color: "var(--negative)" }}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* VIEW 9: ATLAS AI RESEARCH CANVAS */}
        {intent.view === "ai" && (
          <section data-testid="canvas-ai" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4" style={{ borderBottom: "1px solid var(--border)" }}>
              <div>
                <h1 className="font-editorial text-3xl m-0">ATLAS Intelligence</h1>
                <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {aiResponse?.modelGateway.note || "Deterministic financial tools + structured RAG evidence."}
                </p>
              </div>
              <select
                aria-label="Response language"
                value={aiLang}
                onChange={(e) => setAiLang(e.target.value)}
                className="px-3 py-1 rounded-full text-xs"
                style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
              >
                <option value="auto">Auto Language</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="gu">Gujarati (ગુજરાતી)</option>
                <option value="hinglish">Hinglish</option>
              </select>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (aiQueryInput.trim()) {
                  dispatchIntent({ view: "ai", query: aiQueryInput.trim(), instrumentId: currentInstrumentId, label: `AI · ${aiQueryInput.slice(0, 20)}` });
                }
              }}
              className="flex gap-3"
            >
              <input
                value={aiQueryInput}
                onChange={(e) => setAiQueryInput(e.target.value)}
                placeholder="Ask a research question (e.g. Analyse RELIANCE for a positional trade)…"
                className="flex-1 px-4 py-2 rounded-full text-sm"
                style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface-white)" }}
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-sm cursor-pointer"
                style={{ backgroundColor: "var(--accent)", color: "#FFF", border: "none" }}
              >
                Investigate
              </button>
            </form>

            {aiResponse && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2 text-xs">
                  {aiResponse.agentsInvoked.map((ag) => (
                    <span
                      key={ag}
                      className="px-2.5 py-0.5 rounded-full"
                      style={{ backgroundColor: "var(--bg-soft)", color: "var(--text-primary)" }}
                    >
                      {ag}
                    </span>
                  ))}
                  {aiResponse.toolCalls.map((tc, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                    >
                      tool:{tc.tool}
                    </span>
                  ))}
                </div>

                <div className="space-y-3">
                  {aiResponse.blocks.map((blk, idx) => (
                    <div
                      key={idx}
                      className="py-3 pl-4"
                      style={{ borderLeft: "2px solid var(--accent)" }}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-1" style={{ color: "var(--text-secondary)" }}>
                        <strong style={{ color: "var(--accent)" }}>{blk.claimType}</strong>
                        {blk.instrument && <span>· {blk.instrument}</span>}
                        {blk.dataStatus && <span>· {blk.dataStatus}</span>}
                        {blk.source && <span>· {blk.source}</span>}
                      </div>
                      <p className="m-0 text-sm leading-relaxed">{blk.text}</p>
                    </div>
                  ))}
                </div>

                {aiResponse.recommendedCanvasIntent && (
                  <button
                    type="button"
                    onClick={() =>
                      dispatchIntent({
                        view: (aiResponse.recommendedCanvasIntent?.view as "instrument") || "instrument",
                        instrumentId: aiResponse.recommendedCanvasIntent?.instrumentId || "NSE:IDX:NIFTY50",
                        label: aiResponse.recommendedCanvasIntent?.instrumentId?.split(":").pop() || "Canvas",
                      })
                    }
                    className="px-4 py-1.5 rounded-full text-xs cursor-pointer"
                    style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                  >
                    Morph Canvas to {aiResponse.recommendedCanvasIntent.view} →
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {/* The Beacon — single bottom-center command surface */}
      <Beacon
        instruments={instruments}
        currentInstrumentId={currentInstrumentId}
        onIntent={dispatchIntent}
        onNavigateHome={() => router.push("/")}
      />
    </div>
  );
}

export function AtlasCanvas() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading ATLAS Canvas…</div>}>
      <AtlasCanvasInner />
    </Suspense>
  );
}
