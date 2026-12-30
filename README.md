# ATLAS Horizon

**See the Market. Understand Everything.**

ATLAS Horizon is an AI-powered financial intelligence and research environment focused on Indian markets (NSE, BSE) with global macro context.

## Key Architectural Features
- **Original Spatial UI:** Zero sidebars, zero persistent navbars, zero card grids. Built around **The Beacon** (`⌘K` / `Ctrl-K`), **The Canvas**, **Context Strata**, **The Ribbon**, **Depth Layer**, and the 7-stage **Scroll Narrative** (`/`) powered by real historical NSE data (`2026-12-29`).
- **Accountable Data Layer:** Mandatory `MarketDataPoint` envelope carrying `dataType` (`LIVE | DELAYED | EOD | HISTORICAL | SIMULATED`), `freshness`, `quality`, `source`, and `entitlement` on every record.
- **Deterministic Quant Core:** Pure-NumPy technical indicators validated to `1e-6`, Black-Scholes Greeks & option strategy payoff calculator, nested AND/OR Opportunity Radar, causal bar-by-bar backtester, and paper trading desk (`SIMULATED`).
- **ATLAS AI Engine:** Pluggable Model Gateway (Ollama / OpenAI-compatible / honest deterministic-tools-only fallback), 3-layer RAG knowledge base, 7 specialist agents, and Evidence Verification Engine distinguishing `FACT | CALCULATION | INTERPRETATION | ASSUMPTION | SCENARIO`.

## Local Setup

### 1. Environment
```bash
cp .env.example .env
```

### 2. Backend (FastAPI + DuckDB + SQLite/PostgreSQL)
```bash
uv venv .venv
.venv\Scripts\activate
uv pip install -e .
uvicorn atlas_api.main:app --reload --port 8000
```

### 3. Frontend (Next.js)
```bash
corepack pnpm install
corepack pnpm dev
```
Open `http://localhost:3000` for the Scroll Narrative and `http://localhost:3000/app` for The Canvas.

### 4. Docker Compose (PostgreSQL + pgvector + API)
```bash
docker compose up --build
```

### 5. Running Tests
```bash
# Backend unit, financial, data-quality, integration, security & AI honesty tests
.venv\Scripts\python.exe -m pytest -v

# Frontend unit tests
corepack pnpm --filter @atlas/web test

# End-to-end Playwright tests
corepack pnpm --filter @atlas/web test:e2e
```
