# ATLAS Horizon — Security & Privacy Architecture

## 1. Threat Model & Mitigations

| Threat / Attack Vector | Impact | Implemented Mitigation | Verification |
|---|---|---|---|
| **Cross-user portfolio / order / AI memory access (IDOR)** | Unauthorized disclosure of private financial holdings or trades | All user-owned tables (`portfolios`, `holdings`, `paper_orders`, `saved_screens`, `broker_credentials`, `ai_conversations`, `journal_entries`) enforce `user_id == current_user.id` derived strictly from verified JWT `sub`. | `test_portfolio_and_broker_cross_user_isolation_and_encryption` |
| **Broker API key & token theft at rest** | Compromise of user's private brokerage account | Credentials encrypted with Fernet (`AES-128-CBC` + `HMAC-SHA256`, `cryptography.fernet`) via `ATLAS_ENCRYPTION_KEY`. API responses return `maskedKey` only; raw secrets never logged or returned. | `test_broker_secret_encrypted_in_db` |
| **Credential stuffing / weak password hashing** | Account takeover | Passwords hashed with `Argon2id` (`argon2-cffi`); JWTs use HS256 with expiry + single-use refresh token rotation (`refresh_tokens.revoked`). | `apps/api/atlas_api/core/security.py` |
| **Secret leakage in client JS bundle or Git** | Exposure of signing/encryption keys | Only `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_WS_BASE_URL` are exposed to Next.js. `.env` is gitignored. | `tests/unit/test_bundle_security.py` |
| **Malicious or oversized CSV uploads (DoS / memory exhaustion)** | Server OOM or parser hang | `enforce_csv_upload_bounds()` enforces UTF-8 decoding, `<= 5 MB` payload size, and `<= 50,000` rows before parsing, plus strict numeric/OHLC validation. | `apps/api/atlas_api/core/security.py` |
| **API flooding / scraping abuse** | Service degradation | Per-client sliding-window rate limiter middleware (`SlidingWindowRateLimiter`) returning `429 Too Many Requests` + `Retry-After`. | `test_rate_limit_enforced` |
| **Unauthorized multi-user broker data pooling** | SEBI / exchange terms breach | Broker adapter boundary (`providers/broker/provider.py`) enforces `private_use_confirmed=True` and isolates credentials per `user_id`. | `DATA_POLICY.md` + `auth.py` |
| **Lack of forensic audit trail** | Unattributed state mutations | Immutable `audit_logs` records written on registration, login, broker attach, portfolio edits, paper orders, and authenticated AI queries. | `infrastructure/monitoring/audit.py` |

## 2. Production Deployment Hardening Checklist
1. Set unique 32+ byte `ATLAS_SECRET_KEY` and valid Fernet `ATLAS_ENCRYPTION_KEY` in environment secrets (never defaults).
2. Terminate TLS 1.3 via reverse proxy (Caddy/Nginx/Cloudflare) and restrict `allow_origins` in `CORSMiddleware` to production origins only.
3. Run PostgreSQL 16 + `pgvector` behind private network VPC with SSL enabled.
4. Set `Secure; HttpOnly; SameSite=Lax` cookies if moving JWT storage from memory to cookies (add double-submit CSRF token when cookie auth is enabled).
