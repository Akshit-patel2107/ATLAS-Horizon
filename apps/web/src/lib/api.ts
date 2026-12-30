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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000";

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

export const atlasApi = {
  health: () => request<{ status: string; primaryProvider: { name: string; dataType: string; freshness: string } }>("/api/v1/health"),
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
  optionChain: (underlying: string) =>
    request<OptionChainSnapshot>(`/api/v1/derivatives/chain/${encodeURIComponent(underlying)}`),
  loadSampleOptionChain: () =>
    request<OptionChainSnapshot>("/api/v1/derivatives/load-sample", { method: "POST" }),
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
  aiQuery: (query: string, language?: string, token?: string | null) =>
    request<AIQueryResponse>("/api/v1/ai/query", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({ query, language: language || null }),
    }),
  register: (email: string, fullName: string, password: string) =>
    request<{ user: { id: string; email: string; fullName: string }; accessToken: string; refreshToken: string }>(
      "/api/v1/auth/register",
      { method: "POST", body: JSON.stringify({ email, fullName, password }) }
    ),
  login: (email: string, password: string) =>
    request<{ user: { id: string; email: string; fullName: string }; accessToken: string; refreshToken: string }>(
      "/api/v1/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) }
    ),
  me: (token: string) =>
    request<{ id: string; email: string; fullName: string }>("/api/v1/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    }),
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
  portfolio: (token: string) =>
    request<Record<string, unknown>>("/api/v1/portfolio", { headers: { Authorization: `Bearer ${token}` } }),
  addHolding: (token: string, body: { instrumentId: string; quantity: number; averagePrice: number }) =>
    request("/api/v1/portfolio/holdings", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
  paperOrders: (token: string) =>
    request<Record<string, unknown>[]>("/api/v1/paper/orders", { headers: { Authorization: `Bearer ${token}` } }),
  placePaperOrder: (token: string, body: Record<string, unknown>) =>
    request("/api/v1/paper/orders", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
};
