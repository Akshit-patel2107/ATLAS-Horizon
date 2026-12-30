// AUTO-GENERATED from FastAPI OpenAPI schema via scripts/gen_types.py
// API Title: ATLAS Horizon API v1.0.0

export interface ApiEnvelope<T = unknown> {
  data: T;
  source: string;
  as_of: string;
  fetched_at: string;
  status: "live" | "delayed" | "eod" | "historical" | "sample" | "unavailable";
  quality: "verified" | "partial" | "quarantined" | "unverified";
  warnings: string[];
}

export type OpenApiPaths = [
  "/api/v1/ai/history",
  "/api/v1/ai/query",
  "/api/v1/alerts",
  "/api/v1/alerts/{alert_id}",
  "/api/v1/amfi/nav",
  "/api/v1/auth/login",
  "/api/v1/auth/me",
  "/api/v1/auth/preferences",
  "/api/v1/auth/recover",
  "/api/v1/auth/refresh",
  "/api/v1/auth/register",
  "/api/v1/backtest/run",
  "/api/v1/broker/credentials",
  "/api/v1/broker/credentials/{cred_id}",
  "/api/v1/broker/holdings/{cred_id}",
  "/api/v1/broker/oauth-url",
  "/api/v1/data-health",
  "/api/v1/data-health/refresh",
  "/api/v1/derivatives/chain/{underlying}",
  "/api/v1/derivatives/import-csv",
  "/api/v1/derivatives/load-sample",
  "/api/v1/derivatives/strategy",
  "/api/v1/drawings",
  "/api/v1/drawings/{drawing_id}",
  "/api/v1/drawings/{instrument_id}",
  "/api/v1/fundamentals/compute",
  "/api/v1/fundamentals/import-csv",
  "/api/v1/fundamentals/load-sample",
  "/api/v1/fundamentals/{instrument_id}",
  "/api/v1/health",
  "/api/v1/instruments",
  "/api/v1/instruments/{instrument_id}/peers",
  "/api/v1/market/candles/{instrument_id}",
  "/api/v1/market/csv/inspect",
  "/api/v1/market/indicators/{instrument_id}",
  "/api/v1/market/intelligence",
  "/api/v1/market/quote/{instrument_id}",
  "/api/v1/mode",
  "/api/v1/news",
  "/api/v1/paper/orders",
  "/api/v1/paper/orders/{order_id}/cancel",
  "/api/v1/portfolio",
  "/api/v1/portfolio/create",
  "/api/v1/portfolio/holdings",
  "/api/v1/portfolio/holdings/{holding_id}",
  "/api/v1/portfolio/import-csv",
  "/api/v1/portfolio/journal",
  "/api/v1/portfolios",
  "/api/v1/replay/{instrument_id}",
  "/api/v1/risk/position-size",
  "/api/v1/scanners/run",
  "/api/v1/scanners/saved",
  "/api/v1/search",
  "/api/v1/trails",
  "/api/v1/trails/{trail_id}",
  "/api/v1/universe",
  "/api/v1/watchlist",
  "/api/v1/watchlist/{item_id}"
];
