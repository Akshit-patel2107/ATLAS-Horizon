# ATLAS Horizon — API Contracts (`/api/v1`)

All endpoints enforce Pydantic v2 request/response validation (`apps/api/atlas_api/schemas.py`) synchronized with TypeScript contracts (`packages/contracts/src/index.ts`).

## 1. Mandatory Market Data Envelope (`MarketDataPoint`)
Every quote and candle record wraps its payload with provenance, lag, freshness, and quality metadata:
```json
{
  "instrumentId": "NSE:IDX:NIFTY50",
  "exchange": "NSE",
  "timestamp": "2026-12-29T10:00:00+00:00",
  "receivedAt": "2026-12-30T09:30:00+00:00",
  "source": "Yahoo Finance public chart endpoint (^NSEI) / NSE historical",
  "dataType": "HISTORICAL",
  "freshness": "FRESH",
  "quality": "VERIFIED",
  "entitlement": "PUBLIC_HISTORICAL_CSV",
  "currency": "INR",
  "timeframe": "1d",
  "payload": {}
}
```
Allowed enum literals:
- `dataType`: `"LIVE" | "DELAYED" | "EOD" | "HISTORICAL" | "SIMULATED"`
- `freshness`: `"FRESH" | "STALE" | "UNKNOWN"`
- `quality`: `"VERIFIED" | "PARTIAL" | "UNVERIFIED"`

## 2. Complete Endpoint Reference

### System & Instruments
- `GET /api/v1/health` — Returns API status, active primary provider `ProviderHealth`, available providers, and `simulateStale`.
- `GET /api/v1/instruments?q=&type=` — Search/filter immutable Instrument Master (`EQ|IDX|FUT|OPT|ETF|MACRO`).
- `GET /api/v1/instruments/{instrument_id}/peers` — Returns contextual peer instruments for The Ribbon.

### Market Data & Indicators
- `GET /api/v1/market/quote/{instrument_id}?provider=` — Latest `MarketDataPoint<QuotePayload>`.
- `GET /api/v1/market/candles/{instrument_id}?timeframe=1d|5m&limit=120&provider=` — Validated OHLCV array + `DataQualityReport`.
- `GET /api/v1/market/indicators/{instrument_id}?timeframe=1d|5m&limit=120&provider=` — Computes `sma20`, `ema20`, `ema50`, `vwap`, `rsi14`, `macd`, `bollinger`, `atr14`, `adx14`, `supertrend`, `stochastic`, `obv`, `volume`, `relativeStrength`. Insufficient history returns `{ ready: false, insufficientReason: "..." }`.
- `POST /api/v1/market/csv/inspect` — Bounded CSV OHLCV upload (`<=5MB`, `<=50k` rows) returning `DataQualityReport`.
- `WS /ws/stream?instrument=&provider=` — Streams permitted quotes + 15s heartbeats with explicit `dataType` and `freshness`.

### Market Intelligence, Scanners & Research
- `GET /api/v1/market/intelligence?provider=` — Indices, 11+ NIFTY sectoral RS scores, constituent breadth, India VIX + 20D realised vol, top-10 concentration, and global context.
- `POST /api/v1/scanners/run` — Evaluates recursive `AND/OR` `conditionTree` across tracked NSE equities; returns `RadarHit[]` with evidence, risk, and invalidation condition.
- `POST /api/v1/scanners/saved` & `GET /api/v1/scanners/saved` — Authenticated per-user saved screeners.
- `POST /api/v1/backtest/run` — Causal bar-by-bar strategy execution (`ema_crossover | rsi_mean_reversion | breakout_20`) returning equity curve, trades, Sharpe (`Rf=6.5%`), Sortino, CAGR, max drawdown.

### Derivatives & Company Fundamentals
- `GET /api/v1/derivatives/chain/{underlying}?expiry=&provider=` — Option chain (`SIMULATED` theoretical Black-Scholes when live chain unavailable), PCR(OI/Vol), Max Pain, Greeks.
- `POST /api/v1/derivatives/import-csv` — Imports user-supplied option-chain CSV (`<=5MB`) computing PCR, Max Pain, and missing Greeks; labelled `HISTORICAL` with user CSV source.
- `POST /api/v1/derivatives/load-sample` — Loads `data/examples/option_chain_nifty_sample.csv` sample fixture.
- `POST /api/v1/derivatives/strategy` — Evaluates multi-leg option strategy expiry payoff, breakevens, max profit/loss, and net Greeks.
- `GET /api/v1/fundamentals/{instrument_id}` — Returns `UNAVAILABLE` unless imported or queried with user filings.
- `POST /api/v1/fundamentals/compute` — Computes ratios (`EPS`, `ROE`, `ROCE`, `D/E`, `ICR`, `FCF`, `P/E`, `P/B`, `EV/EBITDA`) preserving `STANDALONE` vs `CONSOLIDATED` separation.
- `POST /api/v1/fundamentals/import-csv` & `POST /api/v1/fundamentals/load-sample` — Parses user fundamentals CSV or `data/examples/fundamentals_sample.csv` into separate `STANDALONE` and `CONSOLIDATED` ratio records.

### Auth, Broker Vault, Portfolio & Paper Trading (All User-Isolated)
- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me`
- `POST/GET/DELETE /api/v1/broker/credentials` — Fernet-encrypted private broker keys scoped to `current_user.id`.
- `GET /api/v1/portfolio`, `POST/DELETE /api/v1/portfolio/holdings`, `POST /api/v1/portfolio/import-csv`, `GET/POST /api/v1/portfolio/journal`
- `POST /api/v1/risk/position-size`
- `POST/GET /api/v1/paper/orders`, `POST /api/v1/paper/orders/{id}/cancel` (`SIMULATED` only)

### ATLAS AI
- `POST /api/v1/ai/query` — Runs 12-step orchestrator across 7 specialist agents + RAG + deterministic tools + Evidence Verifier (`FACT|CALCULATION|INTERPRETATION|ASSUMPTION|SCENARIO`).
- `GET /api/v1/ai/history` — User-isolated AI research history.
