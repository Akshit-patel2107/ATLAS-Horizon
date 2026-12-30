# ATLAS Horizon — Dependency Register

## Backend Python Dependencies (`pyproject.toml`)

| Package | Version / Constraint | Licence | Purpose | Commercial Safe |
|---|---|---|---|---|
| `fastapi` | `>=0.115.0` (`0.170.4` installed) | MIT | Async HTTP + WebSocket API framework | Yes |
| `uvicorn` | `>=0.30.0` (`0.58.0` installed) | BSD-3-Clause | ASGI server | Yes |
| `pydantic` | `>=2.9.0` (`2.14.4` installed) | MIT | Strict schema validation & contracts | Yes |
| `pydantic-settings` | `>=2.5.0` (`2.16.4` installed) | MIT | Typed environment configuration | Yes |
| `duckdb` | `>=1.1.0` (`2.0.1` installed) | MIT | In-process analytical SQL + Parquet engine | Yes |
| `sqlalchemy` | `>=2.0.35` (`2.1.10` installed) | MIT | Async ORM for Postgres / SQLite | Yes |
| `aiosqlite` | `>=0.20.0` (`0.22.1` installed) | MIT | Local async SQLite driver (dev fallback) | Yes |
| `pg8000` | `>=1.31.0` (`1.31.8` installed) | BSD-3-Clause | Pure-Python PostgreSQL driver | Yes |
| `httpx` | `>=0.27.0` (`0.29.0` installed) | BSD-3-Clause | Async HTTP client (public provider + AI gateway) | Yes |
| `cryptography` | `>=43.0.0` (`51.0.1` installed) | Apache-2.0 / BSD-3-Clause | Encryption at rest for broker secrets (Fernet/AES) | Yes |
| `pyjwt` | `>=2.9.0` (`2.15.1` installed) | MIT | JWT signing and verification | Yes |
| `argon2-cffi` | `>=23.1.0` (`25.1.0` installed) | MIT | Argon2id password hashing | Yes |
| `numpy` | `>=2.0.0` (`2.6.0` installed) | BSD-3-Clause | Vectorized financial & indicator math | Yes |
| `pandas` | `>=2.2.0` (`3.1.2` installed) | BSD-3-Clause | Time-series alignment & CSV ingestion | Yes |
| `python-multipart` | `>=0.0.12` (`0.0.37` installed) | Apache-2.0 | Bounded CSV file uploads | Yes |
| `pytest` / `pytest-asyncio` | `9.2.0` / `1.5.0` (dev) | MIT / Apache-2.0 | Automated unit, integration & financial tests | Yes |

## Frontend JavaScript / TypeScript Dependencies (`apps/web/package.json`)

| Package | Licence | Purpose | Commercial Safe |
|---|---|---|---|
| `next` | MIT | React App Router web framework | Yes |
| `react` / `react-dom` | MIT | UI runtime | Yes |
| `lightweight-charts` | Apache-2.0 | High-performance financial canvas charting | Yes (preserve notice + trademark rules) |
| `echarts` | Apache-2.0 | Payoff surfaces, breadth, correlation & risk charts | Yes |
| `lucide-react` | ISC | Minimal geometric UI icons (no robot/cartoon icons) | Yes |
| `vitest` (dev) | MIT | Frontend unit testing | Yes |
| `@playwright/test` (dev) | Apache-2.0 | End-to-end browser verification | Yes |
| `tailwindcss` (dev) | MIT | Design-token utility CSS | Yes |
