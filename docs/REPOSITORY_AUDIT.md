# ATLAS Horizon — Open-Source Repository Audit

**Audit Date:** 2026-12-30  
**Policy:** Hybrid capability selection with strict licence hygiene. Do not fork whole trading apps or copy AGPL/GPL/Commons-Clause code into ATLAS's codebase.

| Candidate | Repository | Maintainer / Activity | Current Licence | Dependencies, Security & Maintenance Risks | Verdict | How Used in ATLAS |
|---|---|---|---|---|---|---|
| **TradingView Lightweight Charts** | `tradingview/lightweight-charts` | Active (TradingView, v5.x) | **Apache-2.0** | Trademark notice: "Lightweight Charts" is a TradingView trademark; must not imply endorsement. Zero runtime deps, HTML5 canvas. | **APPROVED_DEPENDENCY** | Core interactive OHLCV & indicator overlay rendering in `packages/charts/src/AtlasChart.tsx` |
| **Apache ECharts** | `apache/echarts` | Active (ASF, v5.6.0) | **Apache-2.0** | Permissive; preserve NOTICE file. Clean SVG/Canvas rendering. | **APPROVED_DEPENDENCY** | Option strategy payoff curves and backtest equity curves in `packages/charts/src/AtlasEChart.tsx` |
| **OpenAlgo Core** | `marketcalls/openalgo` | Active | **AGPL-3.0** | Network copyleft: serving modified core over a network triggers AGPL source disclosure. | **REFERENCE_ONLY** | Architectural reference for broker separation; ZERO AGPL code copied into ATLAS |
| **OpenAlgo Charts** | `marketcalls/openalgo-charts` | Active | **Apache-2.0** | Zero runtime dependencies, canvas-based. | **APPROVED_SOURCE_ADAPTATION** | Reference for drawing/overlay interaction patterns |
| **OpenBB Platform** | `OpenBB-finance/OpenBB` | Active | **Apache-2.0** (v5.0.0+, 2026-09-30); earlier versions AGPL-3.0 | Version-specific licensing; individual data extensions carry third-party dataset terms. | **REFERENCE_ONLY** | Reference for provider-registry separation (`providers/base/registry.py`) |
| **Freqtrade** | `freqtrade/freqtrade` | Active | **GPL-3.0** | Strong copyleft; incompatible with proprietary/permissive integration. | **REJECTED** | Not used |
| **Backtesting.py** | `kernc/backtesting.py` | Maintained | **AGPL-3.0+** | Network copyleft triggers source disclosure for SaaS/web backends. | **REJECTED** | Built ATLAS's own causal bar-by-bar backtester in `services/backtesting/engine.py` |
| **VectorBT (Community)** | `polakowo/vectorbt` | Maintained | **Apache-2.0 + Commons Clause** | Commons Clause forbids commercial sale/hosting as a competing product. | **REJECTED** | Not used |
| **Pandas-TA** | `twopirllc/pandas-ta` | Community maintained | **MIT** | Occasional Python/Pandas version lag (e.g. Python 3.14 / Pandas 3.x). | **REFERENCE_ONLY** | Built ATLAS's own pure-NumPy indicator engine validated to `1e-6` |
| **TA-Lib** | `TA-Lib/ta-lib-python` | Maintained | **BSD-2-Clause** (C core **BSD-3-Clause**) | Requires native C library build (blocked on `win_arm64` without MSVC). | **REFERENCE_ONLY** | Reference mathematical definitions only |
| **QuantStats** | `ranaroussi/quantstats` | Maintained | **Apache-2.0** | Pulls heavy plotting/pandas chains. | **REFERENCE_ONLY** | Sharpe/Sortino/Drawdown formulas implemented cleanly in `services/backtesting/engine.py` |
| **PyPortfolioOpt** | `PyPortfolio/PyPortfolioOpt` | Maintained | **MIT** | Requires `cvxpy`/`ecos` C++ solvers lacking `win_arm64` Python 3.14 wheels. | **REFERENCE_ONLY** | Portfolio valuation, HHI, and risk sizing implemented in `services/portfolio` & `services/risk` |
| **yfinance** | `ranaroussi/yfinance` | Active | **Apache-2.0** | Uses Yahoo Finance public endpoints; subject to Yahoo ToS on commercial redistribution. | **REFERENCE_ONLY** | Lightweight async `httpx` chart adapter in `providers/public/provider.py` tagged `DELAYED` |
| **CCXT** | `ccxt/ccxt` | Active | **MIT** | Crypto-focused; out of scope for NSE/BSE primary equity/derivatives focus. | **REFERENCE_ONLY** | Not used |
