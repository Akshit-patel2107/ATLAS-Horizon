import hashlib
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional
import httpx

_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"


def _read_config_var(name: str, default: str = "") -> str:
    if name in os.environ:
        return (os.environ.get(name) or "").strip()
    if os.getenv("PYTEST_CURRENT_TEST") and os.getenv("ATLAS_ENABLE_GEMINI_IN_TESTS", "").lower() != "true":
        return default
    if _ROOT_ENV.exists():
        for raw in _ROOT_ENV.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == name:
                return v.strip().strip('"').strip("'")
    return default


class GeminiGateway:
    """
    Configurable Google Gemini Research Gateway (Section 1-3 of Gemini Integration Spec):
    - Reads GEMINI_API_KEY and ATLAS_GEMINI_MODEL from server env / .env only (never exposed to client).
    - Never forwards private user portfolio/trade logs when ATLAS_GEMINI_PAID_TIER=false (Free Tier privacy rule).
    - Enforces daily request ceiling, monthly spend budget tracking, response cache, and 429/timeout fallback.
    """

    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, dict]] = {}
        self._requests_today = 0
        self._last_day = datetime.now(timezone.utc).date()
        self._spent_usd_month = 0.0

    def config_status(self) -> dict:
        key = _read_config_var("GEMINI_API_KEY")
        model = _read_config_var("ATLAS_GEMINI_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite"
        paid_tier = _read_config_var("ATLAS_GEMINI_PAID_TIER", "false").lower() == "true"
        daily_cap = int(_read_config_var("ATLAS_GEMINI_DAILY_CAP", "250") or "250")
        monthly_budget_usd = float(_read_config_var("ATLAS_GEMINI_MONTHLY_BUDGET_USD", "10.0") or "10.0")
        return {
            "configured": bool(key),
            "model": model,
            "paidTier": paid_tier,
            "searchGroundingEnabled": paid_tier and (_read_config_var("ATLAS_GEMINI_SEARCH_GROUNDING", "false").lower() == "true"),
            "requestsToday": self._requests_today,
            "dailyCap": daily_cap,
            "estimatedMonthUsd": round(self._spent_usd_month, 5),
            "monthlyBudgetUsd": monthly_budget_usd,
            "privacyNote": (
                "Paid tier enabled: inputs excluded from model training."
                if paid_tier
                else "Free/unconfigured tier: personal trades/portfolios withheld and live Search Grounding disabled."
            ),
        }

    def _estimate_cost(self, in_tokens: int, out_tokens: int) -> dict:
        usd = (in_tokens / 1_000_000.0) * 0.10 + (out_tokens / 1_000_000.0) * 0.40
        inr = usd * 85.0
        return {"usd": round(usd, 6), "inr": round(inr, 4), "inputTokens": in_tokens, "outputTokens": out_tokens}

    async def synthesize_analysis(
        self,
        *,
        query: str,
        data_pack: dict[str, Any],
        contains_personal_trades: bool = False,
        language: str = "en",
    ) -> Optional[dict]:
        st = self.config_status()
        if not st["configured"]:
            return None
        if contains_personal_trades and not st["paidTier"]:
            return {
                "used": False,
                "reason": "Free-tier privacy block: personal portfolio/trade details never sent on free tier.",
                "text": None,
                "costEstimate": {"usd": 0.0, "inr": 0.0},
            }

        today = datetime.now(timezone.utc).date()
        if today != self._last_day:
            self._last_day = today
            self._requests_today = 0

        if self._requests_today >= st["dailyCap"] or self._spent_usd_month >= st["monthlyBudgetUsd"]:
            return {
                "used": False,
                "reason": "Daily request cap or monthly spending limit reached — deterministic facts only.",
                "text": None,
                "costEstimate": {"usd": 0.0, "inr": 0.0},
            }

        cache_key = hashlib.sha256(f"{st['model']}|{language}|{query}|{repr(data_pack)}".encode()).hexdigest()
        cached = self._cache.get(cache_key)
        if cached and (time.time() - cached[0]) < 900:
            return cached[1]

        key = _read_config_var("GEMINI_API_KEY")
        prompt = (
            f"You are ATLAS Intelligence, an institutional-grade quantitative financial analyst. Respond clearly in language '{language}'. "
            "STRICT GROUNDING RULE: Cite ONLY numbers, symbols, headlines, and dates explicitly present inside the DATA PACK below. "
            "DO NOT perform ANY arithmetic (no additions, subtractions, sums, differences, or computed price levels) because all price envelopes (atr1dLow, atr1dHigh, atr5dLow, atr5dHigh, low20d, high20d, sma20, ema20, ema50) are already pre-computed in DATA PACK — quote them verbatim! "
            "NEVER invent prices, financial ratios, targets, guarantees, or buy/sell recommendations. "
            "When discussing likely behaviour or scenarios, express conditional statistical paths anchored strictly to the DATA PACK's ATR volatility bands, historical similar-day odds, trend structure (EMA/SMA), RSI/MACD/ADX, and volume/delivery ratios — never guaranteed predictions. "
            "Format concisely using plain text sections (no Markdown hashtags):\n"
            "Summary: (2-3 crisp lines answering the core question)\n"
            "Behaviour & Technical Drivers: (multi-horizon returns, trend structure, momentum, delivery/volume)\n"
            "Conditional Behaviour Outlook: (statistical base rates / ATR volatility envelope + upside & downside invalidation conditions)\n"
            "News & Information Context: (exact headlines & sources from DATA PACK if present, or explicitly note if ticker-specific live news was unavailable)\n"
            "Risks & Evidence Gaps: (missing filings/fundamentals or key uncertainty factors)\n\n"
            f"USER QUESTION: {query}\n\nDATA PACK:\n{repr(data_pack)[:9500]}"
        )
        models_to_try = [st["model"], "gemini-flash-latest"] if st["model"] != "gemini-flash-latest" else [st["model"]]
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = None
                used_model = st["model"]
                for candidate_model in models_to_try:
                    used_model = candidate_model
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{candidate_model}:generateContent"
                    resp = await client.post(
                        url,
                        params={"key": key},
                        json={
                            "contents": [{"parts": [{"text": prompt}]}],
                            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 900},
                        },
                    )
                    if resp.status_code != 404:
                        break
                assert resp is not None
            if resp.status_code == 429:
                return {"used": False, "reason": "Gemini HTTP 429 quota exceeded — fell back cleanly to tool output.", "text": None}
            resp.raise_for_status()
            body = resp.json()
            cands = body.get("candidates", [])
            txt = "".join(p.get("text", "") for p in cands[0]["content"]["parts"]) if cands else ""
            usage = body.get("usageMetadata", {})
            cost = self._estimate_cost(int(usage.get("promptTokenCount", 1400)), int(usage.get("candidatesTokenCount", 550)))
            self._requests_today += 1
            self._spent_usd_month += cost["usd"]
            out = {"used": True, "model": used_model, "text": txt.strip(), "costEstimate": cost}
            self._cache[cache_key] = (time.time(), out)
            return out
        except Exception as exc:
            return {"used": False, "reason": f"Gemini offline/error ({exc}); fell back to verified tool facts.", "text": None}


gemini_gateway = GeminiGateway()
