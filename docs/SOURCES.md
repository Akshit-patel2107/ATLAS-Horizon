# ATLAS Horizon — Verified Data Sources & Library Licences (`SOURCES.md`)

**Last Verified:** 2026-12-30  
**Operating Policy:** Personal Mode runs on localhost for a single authenticated owner. **Public Mode** (`PUBLIC_MODE=true`) hides all exchange data until a commercial exchange/vendor licence is obtained.

---

## 1. Official & Free Data Sources Audited

| Source | Endpoint / Format | Auth / Cost | Terms, Limits & Compliance Notes | Status in ATLAS |
|---|---|---|---|---|
| **NSE UDiFF Cash Bhavcopy** | `https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_YYYYMMDD_F_0000.csv.zip` | Free / Unauthenticated | Official NSE EOD cash market report keyed by `ISIN`, `TckrSymb`, `SctySrs` (`EQ`, `BE`, `SM` SME, `ETF`). NSE Terms prohibit scraping/commercial redistribution; used strictly in **Personal Mode** local research. | **WORKING (Personal Mode EOD)** |
| **NSE Full Delivery Bhavcopy** | `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_DDMMYYYY.csv` | Free / Unauthenticated | Official NSE delivery quantity & delivery % (`DELIV_QTY`, `DELIV_PER`). Personal Mode only. | **WORKING (Personal Mode EOD)** |
| **NSE Indices Daily EOD** | `https://nsearchives.nseindia.com/content/indices/ind_close_all_DDMMYYYY.csv` | Free / Unauthenticated | Official NSE index OHLC, volume, turnover, P/E, P/B, Div Yield for NIFTY 50, NIFTY Bank, Sectorals, Midcap, Smallcap, India VIX. Personal Mode only. | **WORKING (Personal Mode EOD)** |
| **NSE UDiFF F&O Bhavcopy** | `https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_0_0_0_YYYYMMDD_F_0000.csv.zip` | Free / Unauthenticated | Official NSE futures & options EOD contracts (`FinInstrmTp` `STF`/`IDF`/`STO`/`IDO`, expiry, strike, option type, settlement price, OI, OI change). Personal Mode only. | **WORKING (Personal Mode EOD)** |
| **BSE UDiFF Equity Bhavcopy** | `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_YYYYMMDD_F_0000.CSV` | Free / Unauthenticated | Official BSE equity EOD keyed by `ISIN` and BSE `FinInstrmId` (scrip code). BSE policies prohibit commercial redistribution. Personal Mode only. | **WORKING (Personal Mode EOD)** |
| **AMFI Daily Mutual Fund NAV** | `https://www.amfiindia.com/spages/NAVAll.txt` | Free / Unauthenticated | Official AMFI daily NAV across Indian mutual fund schemes with ISIN Growth/Payout mapping. | **WORKING (Live/EOD Adapter)** |
| **RBI Press Releases & LiveMint Markets RSS** | `https://www.rbi.org.in/pressreleases_rss.xml` & `https://www.livemint.com/rss/markets` | Free / Public RSS | Official publisher RSS feeds; headlines + links attributed to publisher with timestamp. Never claims causality unless stated by publisher. | **WORKING (Live RSS Adapter)** |
| **Upstox API v2** | `https://upstox.com/developer/api-documentation` | OAuth2 + API Key/Secret (Free for Upstox clients) | Official personal live quotes, candles, holdings, positions, WebSocket. Explicitly forbids third-party redistribution. Daily token expiry handled via Reconnect flow. | **REQUIRES CONNECTION (Adapter Built)** |
| **FYERS API v3** | `https://fyers.in/open-api/docs/` | OAuth2 AppID + Secret (Free for FYERS clients) | Official personal live quotes, 5y daily / 1y intraday, option chain, holdings, WebSocket. Strictly private own-account use. | **REQUIRES CONNECTION (Adapter Built)** |
| **Angel One SmartAPI** | `https://smartapi.angelbroking.com/docs` | Client ID + API Key + TOTP + Static IP | 3 req/s; strictly private own-account use. | **NEEDS CONNECTION (Vault Ready)** |
| **Corporate Filings / XBRL / Quarterly Statements** | BSE/NSE corporate announcements & user CSV/JSON upload | No clean unauthenticated free bulk JSON/XBRL API | No scraping of gated terminals; ATLAS computes ratios from verified user CSV/JSON imports or shows `Not available`. | **PARTIAL (CSV Import + Honest Unavailable)** |
| **Yahoo Finance Unofficial Endpoint** | Removed as source of truth | N/A | Prohibited as source of truth per Section 6 of Master Build Prompt. Legacy Yahoo CSVs replaced by official NSE/BSE bhavcopy pipeline. | **REMOVED AS SOURCE OF TRUTH** |

---

## 2. Software Libraries & Licences Audited

| Library | Version | Licence | Commercial / Hosting Status | Purpose in ATLAS |
|---|---|---|---|---|
| **TradingView Lightweight Charts** | `^5.0.0` | **Apache-2.0** | Permitted; preserve notice & TradingView trademark disclaimer | Financial candlestick, OHLC, line, area, baseline, Heikin-Ashi, Renko charts |
| **Apache ECharts** | `^5.6.0` | **Apache-2.0** | Permitted; preserve ASF notice | Payoff surfaces, breadth/allocation rings, backtest equity curves |
| **Next.js / React** | `15.5.x` / `19.1.x` | **MIT** | Permitted | Frontend application framework |
| **FastAPI / Pydantic / SQLAlchemy / DuckDB** | `0.170` / `2.14` / `2.1` / `2.0` | **MIT** | Permitted | Async API, validation, ORM, columnar Parquet history |
| **NumPy / Pandas / pg8000 / httpx** | `2.6` / `3.1` / `1.31` / `0.29` | **BSD-3-Clause** | Permitted | Vectorized calculations, CSV/bhavcopy ingestion, HTTP/Postgres |
| **Argon2-cffi / PyJWT / aiosqlite / Lucide** | `25.1` / `2.15` / `0.22` / `0.511` | **MIT / ISC** | Permitted | Auth hashing, JWT sessions, SQLite dev DB, minimal icons |
| **Cryptography (`fernet`)** | `51.0.1` | **Apache-2.0 / BSD-3-Clause** | Permitted | At-rest broker token encryption |
| **OpenAlgo (`marketcalls/openalgo`)** | — | **AGPL-3.0** | Network copyleft if modified/served — **ZERO code copied** | Studied for broker abstraction concepts only |
| **OpenBB (`OpenBB-finance/OpenBB`)** | `v5+` / `<v5` | **Apache-2.0** (v5+) / **AGPL-3.0** (<v5) | Version-dependent — **ZERO code copied** | Studied for provider adapter separation only |
| **Bodoni Moda & Instrument Sans** | Self-hosted `.woff2` | **SIL OFL 1.1** | Permitted for embedding & web self-hosting | Official Obsidian Instrument typography |
