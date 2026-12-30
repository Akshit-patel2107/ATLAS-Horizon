# ATLAS Horizon — Financial Intelligence & Research Observatory

**Primary markets:** NSE & BSE · **Design System:** Void (`#0D0D0D`), Ivory (`#EEEAE4`), Amber (`#B99C72`), Clay (`#B8796A`) · **Zero green, zero fabricated prices**

## Key Capabilities
- **Dot-Matrix Observatory Homepage (`/`):** Animated Magnolia cross-pixel bloom, Bayer 4×4 ordered-dithered rotating orb, and reaching particle figures over flowing contours paired with interactive Sector Explorer, live Lightweight Charts sample preview, Opportunity Radar, live Risk Before Entry widget, and 4 clickable Investigation stages.
- **Observatory Workspace (`/app` — No Permanent Left Sidebar):**
  - **Top Investigation Trail** (`NSE → Today → ...`), `⌘K` Command Bar (`cmdk`), Beginner / Expert mode switch, and `PUBLIC` / `PERSONAL` compliance toggle.
  - **Bottom-Centre Orbit Switcher** connecting `Today`, `Universe`, `Radar`, `Research`, `Derivatives`, `Lab`, `Replay`, `Portfolio`, `Theses`, `Mirror`, `Forecast`, `Intel`, and `Account`.
  - **Right Context Rail:** Empirical `ATLAS Read` & `What Followed Similar Days` (`>= 8` threshold), `Watchlist (8)` SVG sparklines, and Mint/RBI wires + workspace notes.
  - **Expandable Bottom `Ask ATLAS` Dock:** Toggles between compact dock and full-screen observatory answer layout separating verified Facts, Deterministic Calculations, Interpretation, Counter-evidence, Missing Data, and Sources (`en`, `hi`, `gu`, `hinglish`).
- **91-Session NSE/BSE UDiFF Archive & Public Feeds:** Vectorized DuckDB + Parquet pipeline across **7,529** ISIN-keyed securities (`341,705` daily CM bars, `15,197` index bars, `43,633` F&O contracts), live `portal.amfiindia.com` 8-column AMFI Mutual Fund NAVs, Mint/RBI RSS, and CSV imports for portfolios, option chains, and filings.
- **Real Charts & Radial Radar:** Synchronized Lightweight Charts dual panes (`Price/Volume` + `RSI(14)/MACD`), crosshair OHLCV+SMA legend, 8 chart modes, drawing persistence, ECharts sqrt-scaled Sector Treemap, and concentric **Radial Signal Field** in Opportunity Radar.
- **Standout Quantitative & Governance Features:** `Thesis Tracker`, `Filing Changes` (`QoQ`/`YoY` diff), `Trading Mirror` & `Risk Before Entry`, purged walk-forward `Forecasting` with `"No reliable edge"` suppression, causal `Replay`, statutory-cost `Backtester`, `SIMULATED` Paper Orders, read-only `GrowwPrivateAdapter` (`providers/broker/adapters.py`), `GeminiGateway` + `qwen2.5:3b` Ollama recommendation, `docs/LEGAL.md`, and DPDP data export/deletion.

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
- Multi-Viewport Chromium Audit: `AFTER_AUDIT_TOTAL=41 BAD=0` across `1920×1080`, `1440×900`, `1366×768`, and `390×844`

See [BUILD_REPORT.md](BUILD_REPORT.md), [docs/FEATURE_STATUS.md](docs/FEATURE_STATUS.md), and [docs/LEGAL.md](docs/LEGAL.md).
