# ATLAS Horizon — System Architecture

## 1. Architectural Overview
ATLAS Horizon enforces strict boundaries between **typed market-data infrastructure**, **deterministic quantitative engines**, **AI orchestration**, and an **intent-driven spatial canvas frontend**.

```
                   +-------------------------------------------+
                   |      apps/web (Next.js App Router)        |
                   |  Scroll Narrative (/)  |  Canvas (/app)   |
                   |  Beacon (Cmd/Ctrl-K) · Strata · Ribbon    |
                   |  Lightweight Charts (Apache-2.0) · ECharts|
                   +---------------------+---------------------+
                                         | Typed REST /api/v1 + WS /ws/stream
                   +---------------------v---------------------+
                   |       apps/api (FastAPI + Pydantic v2)    |
                   |  Auth (Argon2id + JWT) · Rate Limiting    |
                   |  Audit Logging · User Isolation Guard     |
                   +----+----------------+----------------+----+
                        |                |                |
        +---------------+------+   +-----+------+   +-----+----------------+
        |  Provider Registry   |   | Quant Core |   |   ATLAS AI Engine    |
        |  - CSV (Historical)  |   | Indicators |   |  ModelGateway        |
        |  - Public (Delayed)  |   | BlackSchol |   |   (Ollama/LlamaCpp/  |
        |  - Synthetic (Sim)   |   | Portfolio  |   |    Deterministic)    |
        |  - Broker (Private)  |   | Backtester |   |  RAG (pgvector/SQLite|
        |  - DataQualityEngine |   | Scanners   |   |   + 3 Layers)        |
        +----------+-----------+   +-----+------+   |  7 Specialist Agents |
                   |                     |          |  Evidence Verifier   |
                   |                     |          +----------------------+
        +----------v---------------------v---------------------------------+
        |  Storage Layer                                                   |
        |  - PostgreSQL 16 + pgvector (or SQLite aiosqlite fallback):      |
        |    users, refresh_tokens, broker_credentials, portfolios,        |
        |    holdings, paper_orders, saved_screens, knowledge_embeddings,  |
        |    ai_conversations, audit_logs, schema_migrations               |
        |  - DuckDB + Parquet: historical OHLCV & indicator research       |
        +------------------------------------------------------------------+
```

## 2. Module Map (matching Section 5.2)
| Directory | Python/TS Package | Responsibility |
|---|---|---|
| `apps/web` | `@atlas/web` | Next.js App Router frontend (`/` Scroll Narrative, `/app` spatial Canvas) |
| `apps/api` | `atlas_api` | FastAPI application, Pydantic v2 contracts, routers, auth, rate limiting |
| `packages/design-system` | `@atlas/design-system` | CSS tokens (`#F5F8F2`, `#398B78`, `#344B45`), motion curves, tabular rules |
| `packages/contracts` | `@atlas/contracts` | Shared TypeScript interfaces mirroring Pydantic v2 schemas |
| `packages/shared` | `@atlas/shared` | Indian numbering (`₹`, Indian grouping, U+2212), IST date formatting |
| `packages/ui` | `@atlas/ui` | `AtlasLogo`, `FreshnessBadge`, `NarrativeLoader` |
| `packages/charts` | `@atlas/charts` | Apache-2.0 `lightweight-charts` and `echarts` wrappers |
| `services/instruments` | `atlas_services.instruments` | Immutable Instrument Master (`NSE:IDX:NIFTY50`, equities, global macro) |
| `services/market-data` | `atlas_services.market_data` | `DataQualityEngine` (OHLC, duplicates, jumps, gaps, provider disagreement) |
| `services/indicators` | `atlas_services.indicators` | Pure-NumPy technical indicators validated to `1e-6` |
| `services/analytics` | `atlas_services.analytics` | Market breadth, 11+ NIFTY sectoral RS scores, India VIX/realised vol, global context |
| `services/scanners` | `atlas_services.scanners` | Recursive AND/OR Opportunity Radar screening engine |
| `services/derivatives` | `atlas_services.derivatives` | Black-Scholes Greeks, IV solver, PCR, Max Pain, multi-leg strategy payoff |
| `services/fundamentals` | `atlas_services.fundamentals` | Standalone vs Consolidated financial ratio engine |
| `services/portfolio` & `risk` | `atlas_services.portfolio`, `risk` | Valuation, HHI concentration, sector exposure, position sizing |
| `services/execution` | `atlas_services.execution` | Simulated paper trading order engine (`SIMULATED` only) |
| `services/backtesting` | `atlas_services.backtesting` | Causal bar-by-bar backtester (`t` close → `t+1` open, zero look-ahead) |
| `services/ai` | `atlas_services.ai` | `ModelGateway`, 3-layer RAG, 7 specialist agents, Evidence Verifier, benchmark eval |
| `providers/*` | `atlas_providers.*` | `MarketDataProvider` ABC + `csv`, `public`, `synthetic`, `broker`, `licensed` |
| `infrastructure/*` | `atlas_infra.*` | Async SQLAlchemy + migrations, pgvector store, DuckDB/Parquet store, TTL cache, audit |

## 3. Architecture Decision Records (ADRs)
- **ADR-001 (Dual SQL Backend — PostgreSQL 16 + pgvector / SQLite):** Production targets PostgreSQL 16 + `pgvector` (`docker-compose.yml`, pure-Python `pg8000` driver). Local zero-infra development falls back to `sqlite+aiosqlite` with identical SQLAlchemy models and identical RAG cosine search semantics.
- **ADR-002 (DuckDB + Native Parquet):** DuckDB (`2.0.1`) provides prebuilt `win_arm64` wheels and native `COPY ... (FORMAT PARQUET)` / `read_parquet(...)`, eliminating `pyarrow` C++ build failures on Windows ARM64.
- **ADR-003 (In-Process Cache over Redis):** Single-node deployments use bounded in-memory `AsyncTTLCache` (`infrastructure/cache/ttl_cache.py`) and FastAPI WebSocket rooms; Redis is deferred until multi-worker horizontal scaling is required.
- **ADR-004 (Intent-Driven Spatial UI):** Rejects legacy terminal chrome (sidebars, persistent top navbars, card grids, chat columns) in favour of The Beacon, The Canvas, Context Strata, The Ribbon, Depth Layer, and the Scroll Narrative.
