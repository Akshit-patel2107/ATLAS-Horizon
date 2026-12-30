# ATLAS Horizon — Feature Status Register (`FEATURE_STATUS.md`)

*(Final verified build across Obsidian Instrument rewrite, Phases 1–10)*

| Area | Status | Evidence & Notes |
|---|---|---|
| Phase 1: Obsidian Instrument Design Tokens, Self-Hosted Fonts (`BodoniModa.woff2`, `InstrumentSans.woff2`), Command Bar (`cmdk`), Shell | **Working** | Zero green hex/RGB across frontend (`Select-String` verified 0 matches; Chromium computed `bg` = `rgb(7, 8, 13)`). |
| Phase 2: ISIN Security Master (`6,700` equities/ETFs/indices), NSE/BSE UDiFF Bhavcopy Pipeline (`42,660` daily bars, `1,690` index bars, `43,633` F&O rows), Parquet + DuckDB, Adjustments, Data Health | **Working** | Verified by `BhavcopyPipeline` (`0` quarantined rows) & `tests/integration/test_security_master_and_bhavcopy.py`. |
| Phase 3: Search (ISIN/NSE/BSE code), Company Stage (5 Lenses: `Price`, `Business`, `Events`, `Derivatives`, `Risk`), 8 Chart Types, Persisted Drawings, 3-Subject Split Compare, Evidence Drawer | **Working** | Verified by `next build`, `tsc --noEmit`, and `tests/e2e/atlas.spec.ts`. |
| Phase 4: Universe Sector Map & Accessible Table, Real NSE Breadth, Sectoral RS, India VIX, Quantitative Delivery/RS Opportunity Radar | **Working** | Real DuckDB queries over NSE EOD + Delivery % (`tests/integration/test_security_and_routes.py`). |
| Phase 5: Broker Adapter (`UpstoxPrivateAdapter`, `FyersPrivateAdapter` OAuth2 Read-Only BYOB) | **Working (Needs User Credentials)** | OAuth URL generation + AES-GCM encrypted DB token storage verified (`test_broker_secret_encrypted_in_db`). Live broker fetch awaits user's own OAuth token. |
| Phase 6: Fundamentals CSV Mapper & Fixtures, Live AMFI Mutual Fund NAV & Mint/RBI RSS Feeds | **Working** | Live HTTP 200 public feeds for AMFI + Mint + RBI (`providers/amfi/provider.py`, `providers/news/rss_provider.py`). Public fundamentals without CSV marked `UNAVAILABLE`. |
| Phase 7: Derivatives (Real NSE F&O Bhavcopy Chain, Solved Black-Scholes IV & Greeks, Scenario Sliders) & Multi-Portfolio + XIRR + HHI | **Working** | Verified to `1e-5` (`test_black_scholes_and_iv_match_reference`) & `test_xirr_calculation`. |
| Phase 8: Server-Blocked Causal Replay (`FUTURE_BLOCKED`), Statutory-Cost Causal Backtester, Explicitly-Labelled `SIMULATED` Paper Trading Desk | **Working** | `test_backtest_has_zero_lookahead_bias` & `test_search_replay_public_mode_trails_and_recovery` passed. |
| Phase 9: ATLAS Intelligence (Evidence-Grounded Reports, Prompt-Injection Sanitizer, Unmatched-Number Checker, 50-Q Eval Suite) | **Working (Deterministic Fallback) / Ollama Optional** | `test_ai_benchmark_suite` passed **50/50** across all 7 agents + `en`/`hi`/`gu`/`hinglish`. Live local LLM blocked on host (`ollama` not installed). |
| Phase 10: 10-Chapter Obsidian Scroll Film Homepage, `prefers-reduced-motion` Static Layout, Multi-Resolution Visual Verification | **Working** | Verified across `1366×768`, `1440×900`, `1920×1080`, and mobile `390×844` (`0` console errors, `0` failed requests, `0` horizontal overflow). |
