# ATLAS Horizon — Feature Status Register (`FEATURE_STATUS.md`)

*(Final audited state across Void/Ivory Observatory UX, 91-session Bhavcopy archive, Standout Public Features, Groww BYOB & Gemini/Ollama Gateway — 2026-12-30)*

| Area | Status | Evidence & Notes |
|---|---|---|
| Void/Ivory Observatory Shell, Investigation Trail, Orbit Switcher, Expandable `Ask ATLAS` & Particle Loader | **Working** | Verified across `1920×1080`, `1440×900`, `1366×768`, and `390×844` (`after_audit.mjs`: `41/41` `BAD=0`). Zero green everywhere (`#0D0D0D` Void, `#151515` Surface, `#EEEAE4` Ivory, `#B99C72` Amber, `#B8796A` Clay). |
| Dot-Matrix Artwork Homepage (`/`): Magnolia Bloom, Bayer Dithered Orb, Horizon Figures + Interactive Explorer | **Working** | Verified in `tests/e2e/atlas.spec.ts` Test 1 (`rgb(13, 13, 13)`) + Lightweight Charts demo, Opportunity Radar table, and live Risk sizing preview. |
| 91-Session NSE/BSE UDiFF Bhavcopy Pipeline (`7,529` ISINs, `341,705` bars, `43,633` F&O contracts) | **Working (Personal Mode)** | `bhavcopy_pipeline.ingest_all()` + DuckDB/Parquet + real F&O put-call parity IV (`test_security_master_100_instruments_and_reconciliation`, `test_option_chain_and_fundamentals_csv_imports`). |
| Real Charts Engine (`AtlasChart` synced dual panes, OHLCV+SMA legend, 8 chart modes, drawings) | **Working** | Verified by `next build`, `tsc --noEmit`, `tests/e2e/atlas.spec.ts`, and `1440×900` / `390×844` screenshots. |
| Opportunity Radar Radial Signal Field + Market Universe Treemap & Table | **Working** | Concentric SVG signal strength field beside sortable table (`radar-radial-field`) + sqrt-scaled sector treemap (`MarketsAndDerivativesStages.tsx`). |
| `ATLAS Read` & `What Followed Similar Days`, `Thesis Tracker`, `Filing Changes` Diff, `Trading Mirror` & `Forecasting` | **Working** | Deterministic Python math + purged walk-forward `"No reliable edge"` gate (`test_standout_and_forecasting.py`). |
| Live AMFI Daily Mutual Fund NAVs (`portal.amfiindia.com` 8-column `NAVAll.txt`) & Mint/RBI RSS | **Working** | Live HTTP 200 EOD scheme parsing (`29-Dec-2026` schemes) + 1h disk cache + RSS news wires. |
| Portfolio Intelligence (Guest + Auth), Causal Replay & Statutory Backtester | **Working** | Instant local guest workspace, XIRR/HHI/stress scenarios, future-blocked replay, zero-lookahead backtester (`33 passed, 1 skipped` pytest). |
| Broker BYOB (`GrowwPrivateAdapter`, `Upstox`, `FYERS`) | **Partial (`NEEDS_CONNECTION`)** | Read-only Groww adapter implemented (`providers/broker/adapters.py`); awaits user's `GROWW_ACCESS_TOKEN` & active Groww subscription. |
| ATLAS AI (`GeminiGateway` + `Ollama` + Deterministic Fallback) | **Partial (`DETERMINISTIC_OK`)** | `50/50` AI benchmark passed with unmatched-number verifier and free-tier privacy gate. Live LLM awaits `GEMINI_API_KEY` or `ollama pull qwen2.5:3b`. |
| Legal Compliance, DPDP Data Export/Deletion & Public Mode `403` Gate | **Working** | `docs/LEGAL.md`, `PRIVACY_POLICY_DRAFT.md`, `TERMS_DRAFT.md`, `/privacy/export`, `/privacy/delete-account`. |
