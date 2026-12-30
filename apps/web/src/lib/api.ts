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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8010";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export interface SearchInstrumentItem {
  isin: string;
  instrumentId: string;
  nseSymbol: string | null;
  bseCode: string | null;
  bseSymbol: string | null;
  symbol: string;
  name: string;
  segment: string;
  series: string | null;
  instrumentType: string;
  sector: string;
  lotSize: number;
  tickSize: number;
  hasFno: boolean;
  status: string;
  source: string;
}

export interface UniverseEquityRow {
  isin: string;
  symbol: string;
  bseCode: string | null;
  name: string;
  sector: string;
  segment: string;
  close: number;
  changePercent: number;
  volume: number;
  turnoverCr: number;
  deliveryPct: number | null;
  hasFno: boolean;
}

export const atlasApi = {
  baseUrl: API_BASE,
  health: () =>
    request<{ status: string; primaryProvider: { name: string; dataType: string; freshness: string } }>("/api/v1/health"),
  mode: () => request<{ publicMode: boolean; disclosure: string }>("/api/v1/mode"),
  setMode: (publicMode: boolean) =>
    request<{ publicMode: boolean; disclosure: string }>("/api/v1/mode", {
      method: "POST",
      body: JSON.stringify({ publicMode }),
    }),
  dataHealth: () =>
    request<{
      status: string;
      publicMode: boolean;
      latestBhavcopyDate: string | null;
      latestIndexDate: string | null;
      counts: Record<string, unknown>;
    }>("/api/v1/data-health"),
  refreshDataHealth: () => request<Record<string, unknown>>("/api/v1/data-health/refresh", { method: "POST" }),
  search: (q: string, limit = 25, type = "") =>
    request<SearchInstrumentItem[]>(
      `/api/v1/search?q=${encodeURIComponent(q)}&limit=${limit}${type ? `&type=${encodeURIComponent(type)}` : ""}`
    ),
  universe: (segment = "", limit = 120) =>
    request<{ tradeDate: string | null; dataType: string; source: string; count: number; items: UniverseEquityRow[] }>(
      `/api/v1/universe?limit=${limit}${segment ? `&segment=${encodeURIComponent(segment)}` : ""}`
    ),
  instruments: (q?: string) => request<Instrument[]>(`/api/v1/instruments${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  peers: (id: string) => request<Instrument[]>(`/api/v1/instruments/${encodeURIComponent(id)}/peers`),
  quote: (id: string, provider?: string) =>
    request<MarketDataPoint<QuotePayload>>(
      `/api/v1/market/quote/${encodeURIComponent(id)}${provider ? `?provider=${encodeURIComponent(provider)}` : ""}`
    ),
  candles: (id: string, timeframe: "1d" | "5m" = "1d", limit = 120, provider?: string) =>
    request<{
      instrumentId: string;
      timeframe: string;
      source: string;
      dataType: MarketDataPoint["dataType"];
      freshness: MarketDataPoint["freshness"];
      entitlement: string;
      currency: string;
      candles: CandlePayload[];
      qualityReport: DataQualityReport;
    }>(
      `/api/v1/market/candles/${encodeURIComponent(id)}?timeframe=${timeframe}&limit=${limit}${
        provider ? `&provider=${encodeURIComponent(provider)}` : ""
      }`
    ),
  replay: (id: string, asOfDate: string) =>
    request<{
      instrumentId: string;
      asOfDate: string;
      availableDates: string[];
      candles: CandlePayload[];
      futureBlocked: boolean;
      dataType: string;
      source: string;
    }>(`/api/v1/replay/${encodeURIComponent(id)}?as_of_date=${encodeURIComponent(asOfDate)}`),
  indicators: (id: string, timeframe: "1d" | "5m" = "1d", limit = 120, provider?: string) =>
    request<{
      instrumentId: string;
      timeframe: string;
      barsCount: number;
      dataType: MarketDataPoint["dataType"];
      freshness: MarketDataPoint["freshness"];
      source: string;
      indicators: Record<string, IndicatorSeries>;
    }>(
      `/api/v1/market/indicators/${encodeURIComponent(id)}?timeframe=${timeframe}&limit=${limit}${
        provider ? `&provider=${encodeURIComponent(provider)}` : ""
      }`
    ),
  marketIntelligence: (provider?: string) =>
    request<MarketIntelligenceSnapshot>(`/api/v1/market/intelligence${provider ? `?provider=${encodeURIComponent(provider)}` : ""}`),
  runScanner: (conditionTree?: unknown) =>
    request<{ count: number; hits: RadarHit[] }>("/api/v1/scanners/run", {
      method: "POST",
      body: JSON.stringify({ conditionTree: conditionTree ?? null }),
    }),
  savedScreens: (token: string) =>
    request<{ id: string; name: string; conditionTree: unknown; alertEnabled: boolean }[]>("/api/v1/scanners/saved", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  saveScreen: (token: string, name: string, conditionTree: unknown) =>
    request("/api/v1/scanners/saved", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, conditionTree, alertEnabled: false }),
    }),
  optionChain: (underlying: string, expiry?: string) =>
    request<OptionChainSnapshot>(
      `/api/v1/derivatives/chain/${encodeURIComponent(underlying)}${expiry ? `?expiry=${encodeURIComponent(expiry)}` : ""}`
    ),
  loadSampleOptionChain: () => request<OptionChainSnapshot>("/api/v1/derivatives/load-sample", { method: "POST" }),
  importOptionChainCsv: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/v1/derivatives/import-csv`, { method: "POST", body: form });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as OptionChainSnapshot;
  },
  evaluateStrategy: (body: { spot: number; lotSize: number; daysToExpiry: number; vol: number; legs: unknown[] }) =>
    request<{
      maxProfit: number | null;
      maxLoss: number | null;
      unlimitedProfit: boolean;
      unlimitedLoss: boolean;
      breakevens: number[];
      netGreeks: Record<string, number>;
      payoffCurve: { spot: number; pnl: number }[];
      dataType: MarketDataPoint["dataType"];
      methodology: string;
    }>("/api/v1/derivatives/strategy", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  fundamentals: (id: string) =>
    request<{ instrumentId: string; status: string; message: string; canImport: boolean }>(
      `/api/v1/fundamentals/${encodeURIComponent(id)}`
    ),
  computeFundamentals: (body: Record<string, unknown>) =>
    request<{ instrumentId: string; basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }>(
      "/api/v1/fundamentals/compute",
      { method: "POST", body: JSON.stringify(body) }
    ),
  loadSampleFundamentals: () =>
    request<{
      count: number;
      dataType: string;
      source: string;
      records: { instrumentId: string; basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }[];
    }>("/api/v1/fundamentals/load-sample", { method: "POST" }),
  importFundamentalsCsv: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/api/v1/fundamentals/import-csv`, { method: "POST", body: form });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as {
      count: number;
      dataType: string;
      source: string;
      records: { instrumentId: string; basis: string; period: string; source: string; publishedDate: string; ratios: Record<string, number | null> }[];
    };
  },
  runBacktest: (body: { instrumentId: string; strategy: string; timeframe?: string; transactionCostBps?: number; slippageBps?: number }) =>
    request<BacktestResult>("/api/v1/backtest/run", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  amfiNav: (q = "", limit = 30) =>
    request<{ source: string; dataType: string; fetchedAt: string; count: number; schemes: Record<string, string>[] }>(
      `/api/v1/amfi/nav?q=${encodeURIComponent(q)}&limit=${limit}`
    ),
  news: (q = "", limit = 20) =>
    request<{ source: string; fetchedAt: string; count: number; items: { source: string; title: string; link: string; publishedAt: string; summary: string }[] }>(
      `/api/v1/news?q=${encodeURIComponent(q)}&limit=${limit}`
    ),
  aiQuery: (query: string, language?: string, token?: string | null, instrumentId?: string | null) =>
    request<AIQueryResponse>("/api/v1/ai/query", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({ query, language: language || null, instrumentId: instrumentId || null }),
    }),
  register: (email: string, fullName: string, password: string) =>
    request<{
      user: { id: string; email: string; fullName: string; depthPreference?: string; publicModePref?: boolean };
      recoveryCode: string;
      accessToken: string;
      refreshToken: string;
    }>("/api/v1/auth/register", { method: "POST", body: JSON.stringify({ email, fullName, password }) }),
  login: (email: string, password: string) =>
    request<{
      user: { id: string; email: string; fullName: string; depthPreference?: string; publicModePref?: boolean };
      accessToken: string;
      refreshToken: string;
    }>("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  recoverPassword: (email: string, recoveryCode: string, newPassword: string) =>
    request<{ status: string; message: string }>("/api/v1/auth/recover", {
      method: "POST",
      body: JSON.stringify({ email, recoveryCode, newPassword }),
    }),
  updatePreferences: (token: string, depthPreference: string, publicModePref: boolean) =>
    request<{ status: string; depthPreference: string; publicModePref: boolean }>("/api/v1/auth/preferences", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ depthPreference, publicModePref }),
    }),
  me: (token: string) =>
    request<{ id: string; email: string; fullName: string }>("/api/v1/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  trails: (token: string) =>
    request<{ id: string; title: string; steps: Record<string, unknown>[]; notes: string; createdAt: string }[]>("/api/v1/trails", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  saveTrail: (token: string, body: { title: string; steps: Record<string, unknown>[]; notes?: string }) =>
    request<{ id: string; title: string }>("/api/v1/trails", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  deleteTrail: (token: string, id: string) =>
    request(`/api/v1/trails/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  drawings: (token: string, instrumentId: string) =>
    request<{ id: string; instrumentId: string; drawingType: string; payload: { price: number; label?: string } }[]>(
      `/api/v1/drawings/${encodeURIComponent(instrumentId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    ),
  saveDrawing: (token: string, body: { instrumentId: string; drawingType: "horizontal" | "trendline" | "fibonacci"; payload: Record<string, unknown> }) =>
    request<{ id: string }>("/api/v1/drawings", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  deleteDrawing: (token: string, id: string) =>
    request(`/api/v1/drawings/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  portfolios: (token: string) =>
    request<{ id: string; name: string; cashInr: number; createdAt: string }[]>("/api/v1/portfolios", {
      headers: { Authorization: `Bearer ${token}` },
    }),
  createPortfolio: (token: string, name: string, cashInr = 1000000) =>
    request<{ id: string; name: string; cashInr: number }>("/api/v1/portfolio/create", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, cashInr }),
    }),
  portfolio: (token: string, portfolioId?: string) =>
    request<Record<string, unknown>>(
      `/api/v1/portfolio${portfolioId ? `?portfolio_id=${encodeURIComponent(portfolioId)}` : ""}`,
      { headers: { Authorization: `Bearer ${token}` } }
    ),
  addHolding: (token: string, body: { instrumentId: string; quantity: number; averagePrice: number; portfolioId?: string }) =>
    request("/api/v1/portfolio/holdings", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  deleteHolding: (token: string, id: string) =>
    request(`/api/v1/portfolio/holdings/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  importPortfolioCsv: async (
    token: string,
    file: File,
    opts?: { portfolioId?: string; symbolCol?: string; qtyCol?: string; priceCol?: string }
  ) => {
    const form = new FormData();
    form.append("file", file);
    const params = new URLSearchParams();
    if (opts?.portfolioId) params.set("portfolio_id", opts.portfolioId);
    if (opts?.symbolCol) params.set("symbol_col", opts.symbolCol);
    if (opts?.qtyCol) params.set("qty_col", opts.qtyCol);
    if (opts?.priceCol) params.set("price_col", opts.priceCol);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const res = await fetch(`${API_BASE}/api/v1/portfolio/import-csv${qs}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()) as { importedCount: number; portfolioId: string };
  },
  watchlist: (token: string) =>
    request<{ id: string; instrumentId: string; note: string; quote: { lastPrice: number; changePercent: number; dataType: string } | null }[]>(
      "/api/v1/watchlist",
      { headers: { Authorization: `Bearer ${token}` } }
    ),
  addWatchlist: (token: string, instrumentId: string, note = "") =>
    request("/api/v1/watchlist", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ instrumentId, note }),
    }),
  deleteWatchlist: (token: string, id: string) =>
    request(`/api/v1/watchlist/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  alerts: (token: string) =>
    request<{ id: string; instrumentId: string; condition: string; targetPrice: number; active: boolean; triggered: boolean; referencePrice: number | null; dataType: string }[]>(
      "/api/v1/alerts",
      { headers: { Authorization: `Bearer ${token}` } }
    ),
  createAlert: (token: string, instrumentId: string, condition: "ABOVE" | "BELOW", targetPrice: number) =>
    request("/api/v1/alerts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ instrumentId, condition, targetPrice }),
    }),
  deleteAlert: (token: string, id: string) =>
    request(`/api/v1/alerts/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  brokerCredentials: (token: string) =>
    request<{ id: string; brokerName: string; label: string; maskedKey: string; policy: string; createdAt: string }[]>(
      "/api/v1/broker/credentials",
      { headers: { Authorization: `Bearer ${token}` } }
    ),
  brokerOauthUrl: (token: string, brokerName: string) =>
    request<{ brokerName: string; url: string; policy: string }>(`/api/v1/broker/oauth-url/${encodeURIComponent(brokerName)}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  addBrokerCredential: (token: string, body: { brokerName: string; label: string; apiKey: string; accessToken: string; privateUseConfirmed: boolean }) =>
    request("/api/v1/broker/credentials", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  deleteBrokerCredential: (token: string, id: string) =>
    request(`/api/v1/broker/credentials/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }),
  brokerHoldings: (token: string, credId: string) =>
    request<{ status: string; dataType: string; holdings: unknown[] }>(`/api/v1/broker/holdings/${encodeURIComponent(credId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    }),
  paperOrders: (token: string) =>
    request<Record<string, unknown>[]>("/api/v1/paper/orders", { headers: { Authorization: `Bearer ${token}` } }),
  placePaperOrder: (token: string, body: Record<string, unknown>) =>
    request("/api/v1/paper/orders", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  cancelPaperOrder: (token: string, orderId: string) =>
    request(`/api/v1/paper/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }),
};
