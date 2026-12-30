# ATLAS Horizon — Roadmap

- **Phase 0–7 (Current Build):** Core spatial UI (Beacon, Canvas, Context Strata, Ribbon, Depth Layer, 7-stage Scroll Narrative), Market Data Abstraction + Quality Engine + DuckDB/Parquet, Deterministic Quant Engine (Indicators, Black-Scholes Derivatives, Causal Backtester, Portfolio/Risk), Paper Trading Desk, ATLAS AI Multi-Agent + RAG + Evidence Verifier, Security & Testing.
- **Post-MVP Licensing:** Onboard NSE Data & Analytics / authorized L1+L2 vendor feed into `providers/licensed/` for commercial multi-user live streaming.
- **Live Broker Execution:** Enable user-authorised OAuth flows in `providers/broker/` (Zerodha/Upstox/Fyers/Dhan) strictly scoped per individual user account after regulatory & risk sign-off.
- **Local LLM Acceleration:** Connect `ATLAS_OLLAMA_BASE_URL` to Qwen 2.5 / Llama 3.1 / Mistral local weights for full natural-language synthesis atop the deterministic tool layer.
