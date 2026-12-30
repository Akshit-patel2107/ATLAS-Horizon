# ATLAS Horizon — Feature Status Register (`FEATURE_STATUS.md`)

*(Final audited state across Obsidian Instrument, 91-session Bhavcopy archive, Standout Public Features, Groww BYOB & Gemini/Ollama Gateway — 2026-12-30)*

| Area | Status | Evidence & Notes |
|---|---|---|
| Obsidian Instrument Shell, Watchlist Sparklines, Bottom Dock & `@source` Tailwind v4 | **Working** | Verified across `1920×1080`, `1440×900`, `1366×768`, and `390×844` (`after_audit.mjs`: `41/41` `BAD=0`). Zero green everywhere (`<=3px` radii). |
| Product-First Homepage (`/`), Screener Demo & Capability Walkthrough | **Working** | Verified in `tests/e2e/atlas.spec.ts` Test 1 (`SAMPLE DATA` explicitly labelled; direct link to `/app`). |
| 91-Session NSE/BSE UDiFF Bhavcopy Pipeline (`7,529` ISINs, `341,705` bars, `43,633` F&O contracts) | **Working (Personal Mode)** | `bhavcopy_pipeline.ingest_all()` + DuckDB/Parquet + real F&O put-call parity IV (`test_security_master_100_instruments_and_reconciliation`, `test_option_chain_and_fundamentals_csv_imports`). |
| Real Charts Engine (`AtlasChart` synced dual panes, OHLCV+SMA legend, 8 chart modes, drawings) | **Working** | Verified by `next build`, `tsc --noEmit`, `tests/e2e/atlas.spec.ts`, and `1440×900` / `1920×1080` / `390×844` screenshots. |
| `ATLAS Read` & `What Followed Similar Days` Panel | **Working (Personal Mode)** | Live right panel (`/api/v1/atlas-read/{id}`) with sample-size suppression (`>= 8` similar days) verified in UI and API. |
| `Thesis Tracker` (Measurable Invalidation Rules) | **Working** | `services/analytics/thesis.py` + `ThesisRecord` + `ThesesStage` (`Holding` / `Weakening` / `Broken`; pauses price rules in `PUBLIC` mode). |
| `Filing Changes` Diff (`QoQ` / `YoY`) | **Working** | Deterministic comparison in `services/analytics/filing_diff.py` (`test_filing_diff_and_risk_before_entry_exact_math`). |
| `Trading Mirror` & `Risk Before Entry` | **Working (Public + Personal)** | Statutory-cost position sizing, concentration %, setup/weekday breakdown & mistake attribution (`JournalStage`). |
| `Measured Statistical Forecasting` (Walk-Forward) | **Working (Personal Mode)** | Purged OOS logistic & boosted stump walk-forward across `1D`/`5D`/`20D` with strict `"No reliable edge"` gate (`test_walk_forward_forecast_suppresses_random_walk_edge`). |
| Live AMFI Daily Mutual Fund NAVs (`portal.amfiindia.com` 8-column `NAVAll.txt`) & Mint/RBI RSS | **Working** | Live HTTP 200 EOD scheme parsing (`29-Dec-2026` schemes) + 1h disk cache + RSS news wires. |
| Portfolio Intelligence (Guest + Auth), Causal Replay & Statutory Backtester | **Working** | Instant local guest workspace, XIRR/HHI/stress scenarios, future-blocked replay, zero-lookahead backtester (`33 passed, 1 skipped` pytest). |
| Broker BYOB (`GrowwPrivateAdapter`, `Upstox`, `FYERS`) | **Partial (`NEEDS_CONNECTION`)** | Read-only Groww adapter implemented (`providers/broker/adapters.py`); awaits user's `GROWW_ACCESS_TOKEN` & active Groww subscription. |
| ATLAS AI (`GeminiGateway` + `Ollama` + Deterministic Fallback) | **Partial (`DETERMINISTIC_OK`)** | `50/50` AI benchmark passed with unmatched-number verifier and free-tier privacy gate. Live LLM awaits `GEMINI_API_KEY` or `ollama pull qwen2.5:3b`. |
| Legal Compliance, DPDP Data Export/Deletion & Public Mode `403` Gate | **Working** | `docs/LEGAL.md`, `PRIVACY_POLICY_DRAFT.md`, `TERMS_DRAFT.md`, `/privacy/export`, `/privacy/delete-account` (`test_standout_routes_public_mode_gates_and_dpdp_privacy`). |
