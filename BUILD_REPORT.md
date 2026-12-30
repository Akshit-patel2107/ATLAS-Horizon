# ATLAS Horizon — Final Build & Verification Report

**Report Date:** 2026-12-30  
**Host Environment:** Windows (`win_arm64`), Python `3.14.11`, Node `v24.18.0`, `pnpm 12.31.0`, DuckDB `2.0.1`  

> Every status below adheres strictly to the Honesty Preamble. Nothing is marked `WORKING` unless directly verified by code inspection and passing tests or observed live execution.

---

## 1. Test & Build Execution Summary (Observed)

| Suite / Command | Exact Scope | Observed Result |
|---|---|---|
| `\.venv\Scripts\python.exe -m pytest -v` | Backend unit, indicator reference vectors, derivatives, backtest, data quality, provider contracts, DB/pgvector parity, watchlist/alerts, security, AI benchmark | **25 passed, 1 skipped** (`test_live_postgres_pgvector_when_configured` skipped because `ATLAS_TEST_POSTGRES_URL` is unset on host lacking Docker/Postgres) |
| `corepack.cmd pnpm --filter @atlas/web test` | Frontend Vitest (`apps/web/src/lib/format.test.ts`) | **2 passed** |
| `corepack.cmd pnpm --filter @atlas/web build` | Next.js production build & TypeScript/ESLint check (`apps/web`) | **Passed** (`0` errors; `/`, `/app`, `/icon.svg` built) |
| `corepack.cmd pnpm --filter @atlas/web test:e2e` *(via `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3010` against live Uvicorn + Next.js)* | Playwright E2E (`tests/e2e/atlas.spec.ts`) | **3 passed** (28.4s) |

---

## 2. All 10 Platform Modules — Status Matrix

| # | Module | Status | Evidence (Files, Tests, Commands) | Notes / Host Constraints |
|---|---|---|---|---|
| 1 | **Homepage Scroll Narrative & Brand Shell** (`/`, Beacon, Canvas, Context Strata, Ribbon, Depth Layer, Explore/Analyse/Professional modes, Design Tokens, Logo, FreshnessBadge) | `WORKING` | `apps/web/src/components/ScrollNarrative.tsx`, `Beacon.tsx`, `AtlasCanvas.tsx`, `ContextStrata.tsx`, `TheRibbon.tsx`, `DepthLayer.tsx`, `apps/web/postcss.config.mjs`, `packages/design-system/src/tokens.css`, `packages/ui/*`, `apps/web/src/data/historicalTourData.json`; Playwright tests 1–3 (`tests/e2e/atlas.spec.ts`), Vitest (`format.test.ts`), `next build`, live desktop (1440×900) & mobile (390×844) screenshot audit | All 6 scroll stages, historical NSE CSV (`2026-12-29`) attribution footer, `prefers-reduced-motion` static fallback, zero-forbidden-layout audit (`appTables=0`, `navs=0`, `leftFixedAsides=0`), and `mobileOverflow: false` verified. |
| 2 | **Market Data Infrastructure & Providers** (Instrument Master, Provider Registry, CSV, Public Delayed, Synthetic, DataQualityEngine, DuckDB + Parquet) | `WORKING` *(Public/CSV/Synthetic)* / `STUBBED` *(Broker/Licensed)* | `services/instruments/registry.py`, `services/market-data/quality.py`, `providers/base/*`, `providers/csv/provider.py`, `providers/public/provider.py`, `providers/synthetic/provider.py`, `providers/broker/provider.py`, `providers/licensed/provider.py`, `infrastructure/database/duckdb_store.py`; `test_all_providers_pass_shared_contract`, `test_stale_provider_never_claims_live`, `test_data_quality_catches_injected_defects` | Private broker adapters (`providers/broker`) and commercial exchange feeds (`providers/licensed`) remain `STUBBED` pending user OAuth keys or commercial NSE data-vending licence per `docs/DATA_POLICY.md`. |
| 3 | **Technical Charting & Quantitative Indicators** (SMA, EMA, VWAP, RSI, MACD, Bollinger, ATR, ADX, Supertrend, Stochastic, OBV, Volume, Relative Strength) | `WORKING` | `packages/charts/src/AtlasChart.tsx` (`lightweight-charts` Apache-2.0), `services/indicators/engine.py`, `tests/financial/reference_vectors/indicators_ref.json`; `tests/financial/test_indicators.py` (8 tests passing to `1e-6`), Playwright `atlas-price-chart` & `indicator-strip` | Insufficient-data guard (`test_insufficient_data_never_fakes_output`) verified. |
| 4 | **Market Intelligence & Global Context** (Indices, Constituent Breadth, 11 NIFTY Sectoral RS Scores, India VIX / 20D Realised Vol, Concentration, Global Macro) | `WORKING` | `services/analytics/market_intel.py`; `test_paper_trading_scanner_fundamentals_and_market_intel` (`tests/integration/test_security_and_routes.py`), `apps/web/src/components/AtlasCanvas.tsx` (`canvas-breadth`) | Powered by real historical NSE/global CSVs in `data/historical/`. |
| 5 | **Discovery / Opportunity Radar & Saved Screens** (Recursive AND/OR tree, Evidence, Freshness, Risk, Invalidation) | `WORKING` | `services/scanners/engine.py`, `apps/api/atlas_api/routers/analytics.py`; `test_paper_trading_scanner_fundamentals_and_market_intel`, Playwright `canvas-radar` | Never presents screen score as probability guarantee. |
| 6 | **Derivatives & Strategy Builder** (Option Chain, PCR, Max Pain, Black-Scholes Greeks & IV, Multi-leg Payoff, CSV Import) | `WORKING` *(Theoretical `SIMULATED` + CSV Import)* | `services/derivatives/engine.py`, `services/derivatives/csv_import.py`, `data/examples/option_chain_nifty_sample.csv`, `packages/charts/src/AtlasEChart.tsx`; `test_black_scholes_and_iv_match_reference`, `test_strategy_payoff_and_max_pain`, `test_option_chain_and_fundamentals_csv_imports`, Playwright `load-sample-options-csv` | Live public options endpoint (Yahoo v7) returns HTTP 401; default theoretical chain is explicitly badged `SIMULATED`, while user CSV import (`POST /api/v1/derivatives/import-csv` & `/load-sample`) displays `HISTORICAL` CSV data. |
| 7 | **Company Intelligence (`fundamentals`)** (`STANDALONE` vs `CONSOLIDATED` separation, deterministic ratios, CSV Import) | `PARTIAL` | `services/fundamentals/engine.py`, `services/fundamentals/csv_import.py`, `data/examples/fundamentals_sample.csv`; `test_paper_trading_scanner_fundamentals_and_market_intel`, `test_option_chain_and_fundamentals_csv_imports`, Playwright `load-sample-fundamentals-csv` | Ratio computation and CSV import (`POST /api/v1/fundamentals/import-csv` & `/load-sample`) are `WORKING`. Automated live corporate filings feed is `UNAVAILABLE` without a licensed filings provider; UI honestly displays `Status: UNAVAILABLE` until user imports filings. |
| 8 | **Portfolio Intelligence, Watchlists, Alerts, Risk Sizing & Paper Trading Desk** | `WORKING` | `services/portfolio/engine.py`, `services/risk/engine.py`, `services/execution/paper_engine.py`, `apps/api/atlas_api/routers/portfolio.py`; `test_portfolio_metrics`, `test_portfolio_and_broker_cross_user_isolation_and_encryption`, `test_paper_trading_scanner_fundamentals_and_market_intel`, `test_watchlist_and_alerts_user_isolation`, live browser registration + session persistence across reload | Strict `user_id` isolation across holdings, watchlists, alerts, paper orders, and broker credentials verified. Paper orders explicitly badged `SIMULATED`; live execution is out of scope. |
| 9 | **Research Lab (Causal Backtesting & Market Replay)** | `WORKING` | `services/backtesting/engine.py`, `apps/web/src/components/AtlasCanvas.tsx` (`market-replay`); `test_backtest_has_zero_lookahead_bias` | Evaluates signal on bar `t` close and fills on bar `t+1` open with brokerage & slippage; truncation test proves zero look-ahead bias; bar-by-bar Market Replay hides future candles; documents `6.5%` risk-free rate assumption. |
| 10 | **ATLAS AI Intelligence Engine & Storage Infrastructure** | `PARTIAL` *(AI Engine `WORKING`, Live Ollama `BLOCKED`)* / `PENDING_HOST_VERIFICATION` *(Live Postgres Runtime)* | `services/ai/orchestrator.py`, `rag.py`, `gateway.py`, `eval.py`, `infrastructure/database/migrations.py`, `vector_store.py`, `docker-compose.yml`, `data/knowledge/*.md`; `test_ai_benchmark_suite` (`11/11` cases covering all 7 agents + `en`/`hi`/`gu`/`hinglish` + unavailable honesty + graceful fallback), `test_ai_honesty_tools_and_multilingual`, `test_sqlite_migrations_and_vector_store_parity` | See Section 3 for exact host blockers and setup commands for Ollama and PostgreSQL 16 + `pgvector`. |

---

## 3. Audit Docs, Database & AI Host Blockers

### 3.1 Compliance & Architecture Documentation (`docs/`)
All required documents exist and are substantive:
- `docs/DATA_POLICY.md` — SEBI May 2024 / 2025–2026 circular citations, exact docs URLs and redistribution terms for Groww, Upstox, Angel One, FYERS, Kotak Neo, Zerodha Kite, Dhan, Shoonya, NSE/BSE, Yahoo Finance, plus 12-provider comparison matrix & capability selection table.
- `docs/REPOSITORY_AUDIT.md`, `docs/LICENCE_AUDIT.md`, `docs/DEPENDENCY_REGISTER.md`, `docs/THIRD_PARTY_NOTICES.md` — Verified permissive dependencies only (zero GPL/AGPL/Commons-Clause code in ATLAS).
- `docs/ARCHITECTURE.md`, `docs/API_CONTRACTS.md`, `docs/SECURITY.md`, `docs/AUDIT.md`, `docs/ROADMAP.md`.

### 3.2 PostgreSQL 16 + `pgvector` — `PENDING_HOST_VERIFICATION`
- **Why pending:** Neither `docker` nor `psql` is installed on the host (`C:\Program Files\Docker\Docker\resources\bin\docker.exe => False`).
- **What is verified:** Dual-dialect SQLAlchemy 2.0 models, idempotent migrations (`infrastructure/database/migrations.py`), `KnowledgeEmbedding` vector store (`infrastructure/database/vector_store.py` supporting PostgreSQL `<=>` cosine distance and identical SQLite numpy cosine similarity), and PostgreSQL DDL compilation pass in `test_sqlite_migrations_and_vector_store_parity`.
- **Exact host verification commands (run on any machine with Docker):**
  ```bash
  docker compose up -d postgres
  set ATLAS_TEST_POSTGRES_URL=postgresql+pg8000://atlas:atlas_dev_password@127.0.0.1:5432/atlas_horizon
  .venv\Scripts\python.exe -m pytest tests/integration/test_db_parity.py -v
  ```

### 3.3 Live Ollama LLM Synthesis — `BLOCKED` (Deterministic Fallback `WORKING`)
- **Why blocked:** `ollama` binary is absent on host (`%LOCALAPPDATA%\Programs\Ollama\ollama.exe => False`, `C:\Program Files\Ollama\ollama.exe => False`, `http://localhost:11434` unreachable).
- **Verified behavior:** `ModelGateway` gracefully returns `llmAvailable: false` (`provider: "deterministic-tools-only"`) while the 7-agent orchestrator, RAG vector retrieval, deterministic tool execution, Evidence Verifier (`FACT|CALCULATION|INTERPRETATION|ASSUMPTION|SCENARIO`), and `en`/`hi`/`gu`/`hinglish` responses pass `11/11` cases in `tests/unit/test_ai_eval.py`.
- **Exact host setup commands to enable live local LLM synthesis:**
  ```powershell
  winget install Ollama.Ollama
  ollama pull qwen2.5:7b
  # Ensure .env has ATLAS_AI_PROVIDER=ollama, ATLAS_OLLAMA_BASE_URL=http://localhost:11434, ATLAS_OLLAMA_MODEL=qwen2.5:7b
  ```
