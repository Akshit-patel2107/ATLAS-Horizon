# ATLAS Horizon — Obsidian Instrument

**Professional Indian Market Intelligence, Derivatives Lab & Evidence-Grounded Research Environment**  
Primary markets: **NSE & BSE** · Theme: **Obsidian Instrument** · Zero green, zero fabricated data.

## Key Capabilities
- **Official NSE/BSE Data Pipeline:** Vectorized DuckDB + Parquet ingestion (`services/market-data/bhavcopy.py`) across NSE UDiFF CM Bhavcopy, BSE CM Bhavcopy, NSE Delivery (`sec_bhavdata_full`), NSE Indices (`ind_close_all`), and NSE F&O (`BhavCopy_NSE_FO`) — keyed cleanly by **ISIN** across **6,700** securities.
- **Public Feeds & CSV Workflows:** Live public AMFI Mutual Fund NAVs (`NAVAll.txt`), Mint Markets & RBI Press Releases RSS feeds, plus flexible CSV column mapping for Portfolios and Consolidated/Standalone Corporate Filings.
- **Obsidian Instrument Workspace (`/app`):**
  - `⌘K` Command Bar (`cmdk`) searching across ISIN, NSE symbol, BSE scrip code, stages, and natural-language AI queries.
  - **5-Lens Company Workspace:** `Price` (8 chart modes: Candlesticks, Hollow Ice/Coral, OHLC, Line, Area, Baseline, Heikin-Ashi, Renko, Log/Percent modes, saved H-Line/Fibonacci drawings), `Business`, `Events`, `Derivatives`, and `Risk`, plus 3-subject Split Compare.
  - **Causal Market Replay & Statutory-Cost Backtester:** Strictly prevents look-ahead leakage on `/api/v1/replay/{id}` and models Indian STT + exchange + SEBI statutory charges.
  - **Evidence & AI Drawer:** Tool-grounded responses with unmatched-number verification, prompt-injection sanitization, and multilingual support (`en`, `hi`, `gu`, `hinglish`).
- **10-Chapter Obsidian Scroll Film (`/`):** HTML5 Canvas scroll narrative with `document.visibilitychange` pause, `prefers-reduced-motion` static fallback, and explicit source disclosures.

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
- Backend tests: `.venv\Scripts\python.exe -m pytest -v`
- Frontend unit tests: `cd apps\web; corepack.cmd pnpm test`
- End-to-End Playwright: `cd apps\web; corepack.cmd pnpm exec playwright test`

See [BUILD_REPORT.md](BUILD_REPORT.md) and [docs/FEATURE_STATUS.md](docs/FEATURE_STATUS.md) for audited verification details.
