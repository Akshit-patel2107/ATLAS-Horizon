# ATLAS Horizon — Licence Audit & Compliance Obligations

**Last Reviewed:** 2026-12-30

## 1. Licence Compatibility Matrix
ATLAS Horizon's backend and frontend code uses permissive dependencies only (MIT, BSD-2/3-Clause, Apache-2.0, PSF, ISC) plus MPL-2.0 / LGPL-free runtime bindings where applicable. Copyleft (GPL/AGPL) and source-available/Commons-Clause dependencies are strictly excluded from runtime and bundled code.

## 2. Specific Obligations
1. **Apache-2.0 Dependencies (`lightweight-charts`, `echarts`, `httpx`, `cryptography`, etc.):**
   - Preserve copyright notices and include Apache-2.0 attribution in `THIRD_PARTY_NOTICES.md`.
   - Note TradingView trademark guideline for `lightweight-charts`: do not imply TradingView endorsement or ownership.
2. **MIT & BSD Dependencies (`FastAPI`, `Pydantic`, `SQLAlchemy`, `DuckDB`, `Next.js`, `React`, `NumPy`, `Pandas`, `Playwright`, `Vitest`):**
   - Preserve copyright and permission notices in `THIRD_PARTY_NOTICES.md`.
3. **Excluded Licences Verified Absent:**
   - Zero `GPL`, `AGPL`, or `Commons Clause` packages in `pyproject.toml` or `apps/web/package.json`.
   - `argon2-cffi` is **MIT**; `pg8000` is **BSD-3-Clause**; `aiosqlite` is **MIT**; `PyJWT` is **MIT**.
4. **Data Licences (Separate from Software Licences):**
   - Apache-2.0 code that reads Yahoo Finance does NOT grant commercial data redistribution rights. See `DATA_POLICY.md`.
