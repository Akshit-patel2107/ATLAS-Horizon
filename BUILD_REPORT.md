# ATLAS Horizon — Final Build & Verification Report (Obsidian Instrument)

**Report Date:** 2026-12-30  
**Host Environment:** Windows 11 (`win_arm64`), Python `3.14.11`, Node `v24.18.0`, `pnpm 12.31.0`, DuckDB `2.0.1`  

> Every status below adheres strictly to the Honesty Preamble. Nothing is marked `WORKING` unless directly verified by code inspection and passing tests or observed live execution after final edits.

---

## 1. Test & Build Execution Summary (Observed Post-Final Edit)

| Suite / Command | Exact Scope | Observed Result |
|---|---|---|
| `.venv\Scripts\python.exe -m pytest -v` | Backend unit, extended indicator vectors (`1e-6`), Black-Scholes IV/Greeks, zero-lookahead backtest, data quality, Bhavcopy Security Master (`>=6,000` ISINs) + split continuity, provider contracts, SQLite/pgvector parity, Public Mode lock, password recovery codes, trails/drawings, XIRR, 50-question AI eval | **29 passed, 1 skipped** (`test_live_postgres_pgvector_when_configured` skipped because `ATLAS_TEST_POSTGRES_URL` is unset on host lacking Docker/Postgres) |
| `corepack.cmd pnpm exec tsc --noEmit` *(in `apps/web`)* | Full frontend & shared package TypeScript check | **Passed** (`0` errors) |
| `corepack.cmd pnpm test` *(in `apps/web`)* | Frontend Vitest (`apps/web/src/lib/format.test.ts`) | **3 passed** |
| `corepack.cmd pnpm exec next build` *(in `apps/web`)* | Production Next.js 15.5.31 build (`/`, `/app`, `/icon.svg`) | **Passed** (`0` errors) |
| `corepack.cmd pnpm exec playwright test` *(via `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3010`)* | End-to-End browser verification (`tests/e2e/atlas.spec.ts`) | **3 passed** (20.4s) |
| Multi-Viewport Chromium Audit (`visual_audit.mjs`) | Live rendered verification across `1440×900`, `1366×768`, `1920×1080`, and mobile `390×844` | **0 console errors, 0 failed network requests, 0 horizontal overflow, bg `rgb(7, 8, 13)`, zero green hex codes** |

---

## 2. All 10 Platform Phases & Modules — Status Matrix

| Phase / Module | Status | Verified Files & Tests | Notes / Host Constraints |
|---|---|---|---|
| **Phase 1: Obsidian Instrument Design System, Fonts, `cmdk`, App Shell** | `WORKING` | `packages/design-system/src/tokens.css`, `packages/ui/src/*`, `apps/web/src/fonts/BodoniModa.woff2`, `InstrumentSans.woff2`, `CommandBar.tsx`, `InvestigationCanvas.tsx`; `Select-String` (`0` legacy hex matches); Playwright E2E + Chromium visual audit | Zero green everywhere (`#8FB4FF` Ice up, `#E8786B` Coral down, `#D8B878` Champagne accent, `#07080D` Obsidian canvas). |
| **Phase 2: ISIN Security Master & NSE/BSE UDiFF Bhavcopy Pipeline** | `WORKING` | `services/market-data/bhavcopy.py`, `services/instruments/security_master.py`, `providers/csv/provider.py` (`BhavcopyEODProvider`), `apps/worker/jobs.py`; `test_security_master_100_instruments_and_reconciliation`, `test_all_providers_pass_shared_contract` | **6,700** ISIN-keyed instruments, **42,660** CM bars, **1,690** index bars, **43,633** F&O contracts, `0` quarantined rows; Parquet snapshots exported under `data/parquet/`. Public Mode switch (`/api/v1/mode`) blocks exchange routes (`403`) until vendor licence or Personal Mode. |
| **Phase 3: Search, Company Stage (5 Lenses), 8 Chart Modes, Split Compare & Evidence Drawer** | `WORKING` | `packages/charts/src/AtlasChart.tsx`, `CompanyWorkspace.tsx`, `EvidenceDrawer.tsx`, `apps/api/atlas_api/routers/trails.py`; Playwright test 3 & Chromium audit | Supports Candlesticks, Hollow Ice/Coral, OHLC, Line, Area, Baseline, Heikin-Ashi, Renko, Log/Percent modes, saved H-Line/Fib drawings, and up to 3-subject Split Compare. |
| **Phase 4: Universe Explorer, Market Breadth, Sectoral RS & Opportunity Radar** | `WORKING` | `MarketsAndDerivativesStages.tsx` (`TodayStage`, `UniverseStage`, `RadarStage`), `services/analytics/market_intel.py`, `services/scanners/engine.py`; `test_paper_trading_scanner_fundamentals_and_market_intel` | Real NSE universe breadth (`1,441` adv / `2,217` dec / `127` unch on `2026-12-29`), India VIX (`13.10`), top-10 turnover share (`13.63%`), and NSE Cash Delivery% screener. |
| **Phase 5: Read-Only Broker BYOB (`Upstox v2`, `FYERS v3`)** | `WORKING` *(Needs User Keys)* | `providers/broker/adapters.py`, `apps/api/atlas_api/routers/auth.py` (`/broker/oauth-url`, `/broker/credentials`, `/broker/holdings/{cred_id}`); `test_broker_secret_encrypted_in_db`, `test_portfolio_and_broker_cross_user_isolation_and_encryption` | Fernet/AES encrypted per-user credentials; live broker holdings fetch requires user's own OAuth token. |
| **Phase 6: Fundamentals CSV Mapper, Live AMFI NAV & Mint/RBI RSS** | `WORKING` *(Filings CSV/Fixture)* | `providers/amfi/provider.py`, `providers/news/rss_provider.py`, `services/fundamentals/*`; `test_option_chain_and_fundamentals_csv_imports` | Live public AMFI NAVs & Mint/RBI RSS feeds return HTTP 200; automated filings remain `UNAVAILABLE` unless imported via CSV or Consolidated/Standalone fixture. |
| **Phase 7: Derivatives (Real NSE F&O Bhavcopy) & Multi-Portfolio XIRR/HHI** | `WORKING` | `DerivativesStage`, `PortfolioStage`, `services/derivatives/engine.py`, `services/portfolio/engine.py`; `test_black_scholes_and_iv_match_reference`, `test_strategy_payoff_and_max_pain`, `test_xirr_calculation` | Solves real Black-Scholes IV & Greeks on NSE FO strikes + interactive Bull Call Spread / Iron Condor / Straddle scenario sliders + Newton-Raphson XIRR. |
| **Phase 8: Causal Replay, Statutory-Cost Backtester & Simulated Paper Trading** | `WORKING` | `ReplayStage`, `ResearchStage`, `PaperTradingStage`, `services/backtesting/costs.py`, `services/backtesting/engine.py`; `test_backtest_has_zero_lookahead_bias`, `test_search_replay_public_mode_trails_and_recovery` | `/replay/{id}` strictly blocks future dates; paper orders explicitly badged `SIMULATED`. Note: backtester requires `>=30` historical bars cleanly enforced in `/backtest/run`. |
| **Phase 9: ATLAS AI Engine (Unmatched-Number Verifier & 50-Q Eval)** | `PARTIAL` *(Engine `WORKING`, Ollama `BLOCKED`)* | `services/ai/orchestrator.py`, `eval.py`, `gateway.py`, `rag.py`; `test_ai_benchmark_suite` (**50/50 passed**), `test_ai_honesty_tools_and_structured_report` | Tool-grounded deterministic fallback & prompt-injection scrubbing work end-to-end across `en`/`hi`/`gu`/`hinglish`. Live local Ollama blocked on host (`ollama` not installed). |
| **Phase 10: 10-Chapter Obsidian Scroll Film Homepage (`/`)** | `WORKING` | `apps/web/src/components/ScrollNarrative.tsx`; Playwright tests 1–2 (`prefers-reduced-motion` static fallback + `"Skip to terminal →"`) | Illustrative geometry explicitly disclosed; tab-hidden pause via `document.visibilitychange`. |

---

## 3. Infrastructure Host Boundaries
- **PostgreSQL 16 + `pgvector` (`PENDING_HOST_VERIFICATION`):** Docker and PostgreSQL are absent on this host; runtime defaults cleanly to SQLite + DuckDB + Parquet while preserving dual-dialect migrations (`test_sqlite_migrations_and_vector_store_parity` passed). Run with `ATLAS_TEST_POSTGRES_URL=... pytest tests/integration/test_db_parity.py` on a Docker host.
- **Ollama Local LLM (`BLOCKED`):** `ollama` CLI and `localhost:11434` are unavailable on host. Install Ollama and pull `qwen2.5:7b` to enable live model synthesis alongside the verified tool-grounded verifier.
