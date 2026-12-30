# ATLAS Horizon — Phase 0 Repository & Environment Audit

**Audit Date:** 2026-12-30  
**Target Directory:** `c:\Users\akshi\OneDrive\Desktop\atlas-horizon`  

## 1. Initial Workspace State
- Starting state: greenfield directory created for `atlas-horizon`. No pre-existing legacy code or conflicting trading application was present inside `atlas-horizon/`.
- Host OS & Architecture: Windows (`win_arm64`), Python `3.14.11` (`arm64`), Node.js `v24.18.0`, `corepack` (`pnpm 12.31.0`), `uv 0.13.10`, `git 2.56.1`.

## 2. Runtime Constraints Observed
1. **Docker & PostgreSQL:** Neither `docker` nor local `psql` is installed on the host workstation.
   - **Mitigation / ADR:** `docker-compose.yml` is authored with `pgvector/pgvector:pg16` + FastAPI API container and full SQLAlchemy schema/migrations (`pg8000` / PostgreSQL dialect). For local zero-infra execution on this workstation, the backend connects cleanly to SQLite (`aiosqlite`) via `ATLAS_DATABASE_URL`, while DuckDB (`2.0.1`) runs natively in-process for historical OHLCV and Parquet analytics.
2. **PyArrow on `win_arm64` Python 3.14:** `pyarrow==27.0.0` lacks prebuilt `win_arm64` binary wheels for Python 3.14 and fails CMake compilation without MSVC/Ninja.
   - **Mitigation / ADR:** DuckDB `2.0.1` has a native `win_arm64` wheel and includes built-in native Parquet reading and writing (`COPY ... TO ... (FORMAT PARQUET)` and `read_parquet(...)`), eliminating `pyarrow` as a required runtime dependency.
3. **`psycopg[binary]` on `win_arm64`:** `psycopg-binary` lacks `win_arm64` wheels on PyPI.
   - **Mitigation / ADR:** `pg8000` (BSD-3-Clause, pure Python PostgreSQL driver) is included for PostgreSQL connectivity on `win_arm64` and Linux containers.
4. **Local LLM Inference (`ollama`):** `ollama` binary is not installed locally.
   - **Mitigation:** `services/ai` implements a pluggable `ModelGateway` supporting Ollama, `llama.cpp` / OpenAI-compatible endpoints, and an honest deterministic-tools-only fallback when no LLM endpoint is reachable (never fabricating LLM prose or fake scores).

## 3. Initial Risks & Controls
- **Data Redistribution Risk:** Retail broker APIs prohibit public multi-user market data redistribution. Addressed in `docs/DATA_POLICY.md` via strict `PRIVATE_USE_ONLY` isolation and using attributed public historical/delayed data + user CSV + explicitly badged `SIMULATED` data.
- **Copyleft Licence Risk:** Libraries such as OpenAlgo Core (AGPL-3.0), Backtesting.py (AGPL-3.0+), Freqtrade (GPL-3.0), and vectorbt (Commons Clause) carry restrictions incompatible with closed/proprietary backends. Addressed in `docs/REPOSITORY_AUDIT.md` and `docs/LICENCE_AUDIT.md`.
- **ExecutionPolicy on Windows PowerShell:** `npm.ps1` / `npx.ps1` are blocked by local PowerShell execution policy; `npm.cmd`, `npx.cmd`, and `corepack.cmd pnpm` operate cleanly.
