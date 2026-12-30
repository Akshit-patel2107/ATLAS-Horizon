# ATLAS Horizon — Final Build & Verification Report (Void & Ivory Observatory)

**Report Date:** 2026-12-30  
**Host Environment:** Windows 11 (`win_arm64`, 8 CPUs, `15.60 GB` RAM, no NVIDIA GPU, no Docker daemon, no Ollama CLI, no `GEMINI_API_KEY` configured), Python `3.14.11`, Node `v24.18.0`, `pnpm 12.31.0`, DuckDB `2.0.1`  

> Every status below adheres strictly to the Honesty Preamble. Nothing is marked `WORKING` unless directly verified by code inspection and passing tests or observed live execution after final edits.

---

## 1. Test & Build Execution Summary (Observed Post-Final Edit)

| Suite / Command | Exact Scope | Observed Result |
|---|---|---|
| `.venv\Scripts\python.exe -m pytest -v` | 34 tests across data quality, extended indicator vectors (`1e-6`), Black-Scholes IV/Greeks, zero-lookahead backtest, 91-session Bhavcopy Security Master, Filing Diff & Risk Before Entry exact math, Purged Walk-Forward Forecast gating, Groww health & DPDP privacy/public lock, SQLite/pgvector parity, 50-question AI eval, bundle secret check | **33 passed, 1 skipped** (`test_live_postgres_pgvector_when_configured` skipped because `ATLAS_TEST_POSTGRES_URL` is unset on host lacking Docker/Postgres) |
| `corepack.cmd pnpm exec tsc --noEmit` *(in `apps/web`)* | Full frontend & shared package TypeScript check (`packages/*`, `apps/web`) | **Passed** (`0` errors) |
| `corepack.cmd pnpm exec vitest run` *(in `apps/web`)* | Frontend Vitest unit suite (`apps/web/src/lib/format.test.ts`) | **3 passed** |
| `corepack.cmd pnpm exec next build` *(in `apps/web`)* | Production Next.js 15.5.31 build (`/`, `/app`, `/icon.svg`) | **Passed** (`0` errors) |
| `corepack.cmd pnpm exec playwright test` *(via `ATLAS_SKIP_SERVERS=1` against `127.0.0.1:3010` & `:8010`)* | End-to-End browser verification (`tests/e2e/atlas.spec.ts`) checking `rgb(13, 13, 13)` Void homepage, interactive chart & radar, `investigation-trail`, `orbit-switcher`, `ask-atlas-dock`, `radar-radial-field`, Multi-Pane Chart + `ATLAS Read`, and all inner stages | **2 passed** (`13.5s`, `0` console errors, `0` failed requests) |
| Multi-Viewport Chromium Audit (`after_audit.mjs`) | Rendered browser audit across **`1920×1080`**, **`1440×900`**, **`1366×768`**, and mobile **`390×844`** (`/`, all 13 `/app` modules on desktop, `today` & `company` on mobile) | **`AFTER_AUDIT_TOTAL=41 BAD=0`** (`0` console errors, `0` failed network requests, `0` horizontal overflow) |

---

## 2. All Phases, Modules & Unified Observatory UX — Verified Status

| Phase / Module | Status | Verified Files, Evidence & Tests | Notes / Host Constraints |
|---|---|---|---|
| **Void/Ivory Observatory Shell, Trail, Orbit Switcher & Context Rail** | `WORKING` | `packages/design-system/src/tokens.css`, `packages/ui/src/InstrumentPrimitives.tsx` (Particle Loader), `InvestigationCanvas.tsx`, `CommandBar.tsx`; `after_audit.mjs` (`41/41 BAD=0`) | Zero fixed left sidebar. Top bar hosts Investigation Trail (`NSE → Today → ...`), `⌘K` Command Bar, Beginner/Expert toggle, and Context Rail (`ATLAS Read`, `Watch (8)` sparklines, `Wire & Notes`). Floating bottom-centre Orbit Switcher connects all 13 screens; expandable `Ask ATLAS` dock supports bottom split and full screen. Zero green (`#0D0D0D`, `#151515`, `#EEEAE4`, `#8A8782`, `#B99C72`, `#B8796A`). |
| **Dot-Matrix Homepage (`/`) with Live Sector Explorer & Chart** | `WORKING` | `apps/web/src/components/ScrollNarrative.tsx`; Playwright Test 1 (`rgb(13, 13, 13)`) | Features animated Magnolia cross-pixel bloom (`#bloom`), Bayer 4×4 ordered-dithered rotating orb (`#orb`), reaching particle figures landscape (`#land`) with `prefers-reduced-motion` & offscreen pause, interactive Sector Explorer + Lightweight Charts sample toggle, Opportunity Radar table, live Risk Before Entry widget, and 4 capabilities routing directly into `/app?stage=...`. |
| **91-Session NSE/BSE UDiFF Bhavcopy + Parquet Archive** | `WORKING` *(Personal Mode)* | `services/market-data/bhavcopy.py`, `providers/csv/provider.py`; `bhavcopy_pipeline.ingest_all()` (`7,529` securities, `341,705` daily bars, `15,197` index bars, `43,633` F&O contracts, `1` quarantined, `232` NSE/BSE diffs) | Official NSE CM/Delivery/Indices/FO archives (`Aug–Dec 2026`). Option-chain IV solved against ATM put-call parity forward with real DTE. `PUBLIC` mode locks exchange routes with HTTP `403`. |
| **Real Charts Architecture (`Lightweight Charts` + `ECharts`)** | `WORKING` | `packages/charts/src/AtlasChart.tsx`, `AtlasEChart.tsx`; Playwright Test 2 & Chromium visual audit | Void `#0D0D0D` canvas, Hollow `#EEEAE4` Ivory vs Filled `#B8796A` Clay candles, Amber `#B99C72` SMA, synced lower RSI(14)/MACD pane, crosshair OHLCV+SMA legend bar, 8 chart modes, drawings + undo, TradingView Apache-2.0 attribution. |
| **Opportunity Radar with Radial Signal Field + Market Universe** | `WORKING` *(Personal Mode)* | `MarketsAndDerivativesStages.tsx` (`RadarStage`, `UniverseStage`); Playwright `radar-radial-field` | Concentric polar radar field (`Closer = Stronger`) paired beside sortable screener list, plus sqrt-scaled sector treemap and full-width accessible universe table. |
| **Standout Features: `ATLAS Read`, `Thesis Tracker`, `Filing Diff`, `Trading Mirror`, `Walk-Forward Forecast`** | `WORKING` | `features.py`, `thesis.py`, `filing_diff.py`, `forecasting.py`, `portfolio/engine.py`, `StandoutStages.tsx`; `test_standout_and_forecasting.py` | Empirical similar-day analysis, Holding/Weakening/Broken invalidation triggers, deterministic `QoQ`/`YoY` filing diff, statutory Risk Before Entry + Mirror attribution, and `"No reliable edge"` walk-forward gate. |
| **Portfolio, Research Lab, Causal Replay & Simulated Paper Desk** | `WORKING` *(Guest + Auth)* | `services/backtesting/engine.py`, `PortfolioResearchAndSettings.tsx`; `test_backtest_has_zero_lookahead_bias`, `test_xirr_calculation` | Instant local guest portfolio workspace, XIRR/HHI/stress scenarios, future-blocked replay (`FUTURE_BLOCKED`), statutory-cost backtester, and explicitly labelled `SIMULATED` paper orders. |
| **Public Feeds: AMFI `NAVAll.txt` + Mint/RBI RSS** | `WORKING` | `providers/amfi/provider.py` (8-column `portal.amfiindia.com` parser + 1h disk cache), `providers/news/rss_provider.py` | Verified live `29-Dec-2026` AMFI Mutual Fund NAV scheme retrieval and RSS wires via `/api/v1/amfi/nav` and `/api/v1/news`. |
| **Broker Integrations (`Groww`, `Upstox`, `FYERS`)** | `PARTIAL` *(Adapter `WORKING`, Live Account `NEEDS_CONNECTION`)* | `providers/broker/adapters.py` (`GrowwPrivateAdapter`), `routers/auth.py` (`/broker/groww/health`); `test_groww_adapter_handles_unconfigured_state`, `test_broker_secret_encrypted_in_db` | Read-only Groww BYOB adapter verified. Requires user's active Groww Trading API subscription (`₹499/mo + taxes`) and `GROWW_ACCESS_TOKEN`. |
| **ATLAS AI (`GeminiGateway` + `Ollama` + Deterministic Fallback)** | `PARTIAL` *(Engine `WORKING`, Live LLM `BLOCKED` on host)* | `services/ai/gemini_gateway.py`, `orchestrator.py`, `routers/ai.py`; `test_ai_benchmark_suite` (`50/50`), `test_ai_honesty_tools_and_structured_report` | Tool-grounded orchestrator, unmatched-number verifier, free-tier privacy guard, `PUBLIC` knowledge-only gate, and `en`/`hi`/`gu`/`hinglish`. Live LLM awaits `GEMINI_API_KEY` or `ollama pull qwen2.5:3b` (recommended for 15.6 GB ARM64 host). |
| **Governance, Legal Compliance & Privacy Export/Delete** | `WORKING` | `docs/LEGAL.md`, `docs/PRIVACY_POLICY_DRAFT.md`, `docs/TERMS_DRAFT.md`, `routers/auth.py`; `test_standout_routes_public_mode_gates_and_dpdp_privacy` | Documents SEBI May 2024 / 30-day lag rules, virtual trading prohibitions, Groww redistribution limits, Gemini tier privacy, DPDP Act obligations, and SaaS unit economics. |

---

## 3. Infrastructure & Setup Steps Remaining on Host
1. **PostgreSQL 16 + `pgvector` (`PENDING_HOST_VERIFICATION`):** Docker and PostgreSQL are absent on this Windows ARM64 host; runtime defaults cleanly to SQLite + DuckDB + Parquet (`test_sqlite_migrations_and_vector_store_parity` passed). On a Docker host: set `ATLAS_TEST_POSTGRES_URL` and run `.venv\Scripts\python.exe -m pytest tests/integration/test_db_parity.py`.
2. **Gemini / Ollama Live Inference (`BLOCKED` until credentials/binary configured):** Set `GEMINI_API_KEY` (and `ATLAS_GEMINI_TIER=paid` for personal portfolio analysis) in `.env`, or install Windows ARM64 Ollama and run `ollama pull qwen2.5:3b` (~1.9 GB Q4_K_M).
3. **Public Launch Legal Blockers (`docs/LEGAL.md`):** Do not deploy Personal Mode or unlagged NSE/BSE Bhavcopy prices to public multi-user hosting without an exchange data vendor licence (NSE Data & Analytics / BSE). `PUBLIC` mode automatically enforces HTTP `403` on exchange-derived endpoints.
