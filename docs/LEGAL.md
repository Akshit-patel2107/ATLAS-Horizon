# ATLAS Horizon — Legal, Regulatory & Data-Rights Register (`LEGAL.md`)

**Verification Date:** 2026-12-30  
**Scope:** Indian Equities / Derivatives (NSE, BSE, SEBI, Broker APIs, Google Gemini API, DPDP Act)  
**Disclaimer:** This register documents verified technical & legal terms researched from official public documentation for engineering architecture enforcement. Items marked `[REQUIRES_LAWYER_REVIEW]` must be formally signed off by Indian securities and privacy counsel before launching any public commercial product.

---

## 1. Public Mode (`PUBLIC`) vs Personal Mode (`PERSONAL`) Enforcement

ATLAS Horizon implements a **server-side `PERSONAL` / `PUBLIC` toggle** (`GET/POST /api/v1/mode`, enforced in `apps/api/atlas_api/routers/*` and `providers/base/registry.py`):

- **In `PUBLIC` Mode (verified at API routes — returns `HTTP 403 Forbidden`):**
  - All unlicenced NSE/BSE exchange price endpoints (`/market/quote`, `/market/candles`, `/market/indicators`, `/market/intelligence`, `/search`, `/universe`, `/scanners/run`, `/derivatives/chain`).
  - Walk-forward Statistical **Forecasting** (`/forecast/*`).
  - **"What followed similar days"** historical conditional probability panels (`/atlas-read/*`).
  - Public **Market Replay** (`/replay/*`) and simulated **Paper Trading** (`/paper/*`).
- **Always Available in `PUBLIC` Mode (User-Supplied & Public Rights-Clear Data):**
  - **Trading Mirror** (user-imported trade ledger metrics, setup/weekday/mistake analysis).
  - **Risk Before Entry** (deterministic position sizing from user-entered capital, entry, and stop-loss).
  - **Filing Changes** (code-computed diff of user-uploaded or public filing text/CSV).
  - **Thesis Tracker** (user rationale and user-defined fundamental/manual invalidation triggers; price triggers disabled in `PUBLIC` mode).
  - **Evidence Trail & Ask ATLAS** (strictly scoped to permitted AMFI/RBI/user documents).

---

## 2. SEBI, NSE & BSE Rules

| Area | Verified Policy Summary | ATLAS Architecture Constraint | Counsel Status |
|---|---|---|---|
| **Exchange Data Redistribution (NSE Data & Analytics / BSE Info)** | NSE and BSE treat real-time, delayed, and EOD exchange data as licensed IP. Displaying live or delayed feeds to third-party users on a website/app requires a formal exchange or authorised data vendor licence. | Unlicenced exchange data stays strictly confined to single-user `PERSONAL` mode using official NSE/BSE end-of-day Bhavcopy archives. | `[REQUIRES_LAWYER_REVIEW]` before obtaining NSE/BSE redistribution feed for `PUBLIC` launch. |
| **SEBI Educational Data Lag Circular (May 2024 -> Standardized 30-Day Lag Framework)** | SEBI directed MIIs and intermediaries not to share real-time price data with unregistered third-party apps; standardized a **30-day minimum lag** for investor-education/awareness datasets. However, a 30-day lag **does not** waive exchange IP/licensing requirements for commercial products and **does not** permit stock tips or buy/sell calls. | ATLAS never relabels lagged data as live and locks all exchange feeds in `PUBLIC` mode regardless of lag until a vendor licence is held. | `[REQUIRES_LAWYER_REVIEW]` |
| **SEBI Advisories on Virtual Trading / Fantasy Games** | SEBI warns that online platforms offering virtual/paper trading or price-linked gaming using real-time exchange data are unauthorised. | `/paper/*` is disabled at the API (`403`) in `PUBLIC` mode and is explicitly labelled `SIMULATED` in `PERSONAL` mode. `[REQUIRES_LAWYER_REVIEW]` before any public simulation launch. | `[REQUIRES_LAWYER_REVIEW]` |
| **SEBI Research Analyst (RA) & Investment Adviser (IA) Regulations** | Publishing price targets, directional recommendations (`BUY`/`SELL`), or security-specific future price predictions to the public typically triggers SEBI RA / IA registration requirements. | ATLAS outputs calibrated statistical probability ranges only (1/5/20d) when walk-forward edge exceeds baseline, suppresses forecasts with `"No reliable edge"` otherwise, never issues targets or `BUY`/`SELL` calls, and blocks forecasts entirely in `PUBLIC` mode until RA/IA counsel review. | `[REQUIRES_LAWYER_REVIEW]` (Mandatory before public forecasts) |
| **Digital Personal Data Protection (DPDP) Act (India)** | Collects user accounts, portfolios, trade logs -> ATLAS acts as a Data Fiduciary requiring explicit consent, purpose limitation, security safeguards (encrypted broker secrets/JWTs), data export, and right to erasure. | Implemented JSON Data Export + "Delete All My Data" cascade delete + Draft Privacy Policy & Terms (`docs/PRIVACY_POLICY_DRAFT.md`, `docs/TERMS_DRAFT.md`). | `[REQUIRES_LAWYER_REVIEW]` before public onboarding. |

---

## 3. Broker API Audit — Groww Trade API (User Primary Broker) & Peers

| Broker | Auth & Plan Cost | Rate Limits & History Depth | WebSocket Limits | Redistribution / Multi-User Rights |
|---|---|---|---|---|
| **Groww Trade API** *(Verified Dec 2026 via groww.in/trade-api/docs)* | API Key/Secret + daily token or TOTP (`pyotp`) via `growwapi`. Full Data + Trading plan: **₹499/mo + taxes**. Free tier excludes live streaming & historical candles. | **Orders:** 10/s, 250/min · **Market Data:** 10/s, 300/min · **Account:** 20/s, 500/min. Intraday history: ~3 months (`1m`: 7d, `5m`: 15d, `10m`: 30d, `1h`: 150d, `4h`: 365d/req); Daily/Weekly: ~1,080d/req. | Up to **1,000** concurrent instruments per connection. | **PRIVATE-USE ONLY.** Terms forbid reproducing, selling, redistributing, publishing, entering into shared DBs, or displaying to third-party users. Even per-user BYOB OAuth in a multi-user SaaS requires written commercial broker approval (`[REQUIRES_LAWYER_REVIEW]`). |
| **Upstox API v3** | OAuth2 + Free Read-Only **Analytics Token** (valid 1 year, no order placement). | 50/s, 500/min, 2,000 / 30min. Daily/Weekly from Jan 2000; Minute/Hourly from Jan 2022. | Market Data Feed V3: 2 connections, up to 5,000 keys LTPC / 2,000 Full. | **PRIVATE-USE ONLY.** Explicit ban on showing market data to other users on any website/app/educational/paper platform. |
| **FYERS v3 / Angel One SmartAPI** | OAuth2 / TOTP + static IP mandates for order/data rules. | Angel One: 3 req/s; FYERS: 50 symbols/quote, ~5y daily, ~1y intraday. | Supported via v2/v3 sockets. | **PRIVATE-USE ONLY** unless written redistribution/commercial agreement is signed. |

**Architectural Guarantee:** Server reads user's own `GROWW_API_KEY` / `GROWW_ACCESS_TOKEN` / `UPSTOX_ANALYTICS_TOKEN` strictly from `.env` or per-user encrypted vault. **Never logged, never committed, never sent to the browser, and never served to another user.**

---

## 4. Google Gemini API & Ollama Audit

- **Gemini API Terms & Privacy (`ai.google.dev`):**
  - **Free Tier:** Google may use submitted prompts/content to improve products (including human review). **PROHIBITED** for user portfolio, trades, broker records, or EEA/UK/Switzerland users.
  - **Paid Tier:** Prompts are **not** used to train Google models. Includes **5,000 free Google Search grounding requests/month**; **$14.00 per 1,000 individual search queries** thereafter (note: one prompt can trigger multiple search queries).
  - **Exchange-Derived Data to External AI:** Sending broker/exchange-derived numbers to external third-party LLMs may breach exchange vendor terms unless permitted (`[REQUIRES_LAWYER_REVIEW]`). ATLAS defaults Gemini to configurable server-only key (`GEMINI_API_KEY`), disables live web search without billing, caps requests/spend, never sends personal trades on free tier, and uses **Local Ollama (`qwen2.5:3b` Q4_K_M, Apache-2.0, ~1.9 GB)** or **Deterministic Tool Engine** offline.
  - **Estimated Cost per Analysis (Flash-tier pricing benchmark):** ~`3,000` input tokens + `800` output tokens ≈ **`$0.0006–$0.0018` (~₹0.05–₹0.15)** per structured analysis (excluding Search Grounding if triggered above 5k/mo).

---

## 5. Public SaaS Infrastructure & AI Cost Estimate (Pre-Spend Budgeting)

| Monthly Tier | Infra (Postgres + FastAPI + Next.js + DuckDB Volume) | LLM Inference (Assuming 10 AI analyses/user/mo on Paid Flash) | Exchange Data Feed | Total Est. Cost / Mo *(Excl. Legal/RA)* |
|---|---|---|---|---|
| **100 Beta Users** (`Beta — Zero Exchange Prices`) | ₹2,000 – ₹4,500 ($25–$55: Managed PG + single VPS + object backups) | ~1,000 calls ≈ $1.50 (₹130) + Search free allowance | ₹0 (`PUBLIC` beta without exchange data) | **~₹2,200 – ₹4,700 / mo** |
| **1,000 Active Users** | ₹8,000 – ₹18,000 ($100–$215: Scaled PG + read replica + Redis + Sentry) | ~10,000 calls ≈ $15 (₹1,300) | Commercial NSE CM+FO Authorised Vendor Feed required (~₹40k–₹1.5L+/mo — confirm directly with NSE Data) | **₹10k–₹20k/mo infra** + **Vendor Feed quote** |
| **10,000 Active Users** | ₹40,000 – ₹90,000 ($480–$1,080: Multi-node PG/pgvector, CDN, worker fleet) | ~100,000 calls ≈ $150 (₹13,000) | Commercial Exchange Redistribution Agreement mandatory | **₹53k–₹1.03L/mo infra** + **Exchange Redistribution Licence** |

*(Ask user explicitly before provisioning any paid cloud, Gemini billing, Groww subscription, or exchange vendor plan.)*
