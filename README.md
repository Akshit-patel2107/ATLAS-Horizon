# ATLAS Horizon — Obsidian Instrument

**Professional Indian Market Intelligence, Derivatives Lab & Evidence-Grounded Research Environment**  
Primary markets: **NSE & BSE** · Theme: **Obsidian Instrument** · Zero green, zero fabricated data.

## Key Capabilities
- **91-Session Official NSE/BSE Data Pipeline:** Vectorized DuckDB + Parquet ingestion (`services/market-data/bhavcopy.py`) across 91 NSE UDiFF CM Bhavcopy sessions (`Aug–Dec 2026`), BSE CM Bhavcopy, NSE Delivery (`sec_bhavdata_full`), NSE Indices (`ind_close_all`), and NSE F&O (`BhavCopy_NSE_FO`) — keyed cleanly by **ISIN** across **7,529** securities (`341,705` daily equity bars, `15,197` index bars, `43,633` F&O contracts).
- **Public Feeds & CSV Workflows:** Live public AMFI Mutual Fund NAVs (`portal.amfiindia.com/spages/NAVAll.txt` with 8-column parsing & 1h local cache), Mint Markets & RBI Press Releases RSS feeds, plus flexible CSV column mapping for Portfolios, Option Chains, and Consolidated/Standalone Corporate Filings.
- **Fixed-Viewport Obsidian Instrument Terminal (`/app`):**
  - `⌘K` Command Bar (`cmdk`) searching across ISIN, NSE symbol, BSE scrip code, stages, and natural-language AI queries.
  - Resizable Watchlist (`204px`) with 14-day SVG sparklines, center focus stage, resizable Bottom Dock (`Events`, `News`, `Matches`, `Notes`), and `Ctrl/⌘+J` Right Context Panel (`ATLAS Read & AI`).
  - **5-Lens Company Workspace:** `Price` (synchronized Price/Volume + lower RSI/MACD pane, live OHLCV+SMA legend, Candlesticks, Hollow Ice/Coral, OHLC, Line, Area, Baseline, Heikin-Ashi, Log/Percent modes, H-Line/Trend/Ray/Rect/Fib/Measure tools with undo), `Business` (Filing Changes `QoQ`/`YoY` diff), `Events`, `Derivatives` (put-call parity IV & Greeks), and `Risk`, plus 3-subject Split Compare.
  - **Standout Modules:** `ATLAS Read` & `What Followed Similar Days`, `Thesis Tracker` (Hold/Weakening/Broken numeric rules), `Trading Mirror` & `Risk Before Entry`, purged walk-forward `Forecasting` with automatic `"No reliable edge"` suppression, Causal `Market Replay`, Statutory-Cost `Backtester`, and `SIMULATED` Paper Desk.
  - **ATLAS AI Gateway:** Configurable `GeminiGateway` (`gemini-2.5-flash`) + local `Ollama` (`qwen2.5:3b` recommended on 15.6 GB RAM) + deterministic tool-grounded fallback, unmatched-number verifier, free-tier privacy guard, `PUBLIC` knowledge-only gate, and multilingual support (`en`, `hi`, `gu`, `hinglish`).
- **Product-First Homepage (`/`):** Lightweight Charts showcase, interactive radar filter demo, capability walkthrough, and FAQ with explicit `SAMPLE DATA` badges.

## Legal & Compliance Model (`docs/LEGAL.md`)
- **`PERSONAL` Mode (Default locally):** Reads local NSE/BSE EOD Bhavcopy archives on your machine; read-only Groww BYOB adapter (`providers/broker/adapters.py`) supports per-user token configuration (`GROWW_ACCESS_TOKEN`).
- **`PUBLIC` Mode Lock (`ATLAS_PUBLIC_MODE=true` or header toggle):** Returns HTTP `403` across exchange quotes, candles, forecasts, similar-day panels, replay, and paper trading until an exchange redistribution licence is obtained, while keeping `Trading Mirror`, `Risk Before Entry`, `Filing Changes`, `Thesis Tracker`, AMFI NAVs, and static-knowledge AI active.

## Architecture
- **Frontend:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, TradingView Lightweight Charts, Apache ECharts, `cmdk`, Zustand (`apps/web`, `packages/*`).
- **Backend:** FastAPI, Pydantic v2, SQLAlchemy async (SQLite default / PostgreSQL + pgvector supported), DuckDB + Parquet (`apps/api`, `services/*`, `providers/*`, `infrastructure/*`).
- **Contracts:** Auto-generated OpenAPI TypeScript schema via `scripts/gen_types.py` -> `packages/types/src/generated.ts`.

## Running Locally (Windows PowerShell)
```powershell
# 1. Start FastAPI Backend (port 8010)
.venv\Scripts\python.exe -m uvicorn atlas_api.main:app --host 127.0.0.1 --port 8010

# 2. Start Next.js Frontend (port 3010)
cd apps\web
$env:NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:8010"
corepack.cmd pnpm exec next start -H 127.0.0.1 -p 3010
```

## Verification Suite
- Backend tests: `.venv\Scripts\python.exe -m pytest -v` (`33 passed, 1 skipped` Postgres)
- Frontend unit tests: `cd apps\web; corepack.cmd pnpm exec vitest run` (`3 passed`)
- End-to-End Playwright: `cd apps\web; $env:ATLAS_SKIP_SERVERS="1"; corepack.cmd pnpm exec playwright test` (`2 passed`)

See [BUILD_REPORT.md](BUILD_REPORT.md), [docs/FEATURE_STATUS.md](docs/FEATURE_STATUS.md), and [docs/LEGAL.md](docs/LEGAL.md).
