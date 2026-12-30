import hashlib
import os
import time
from datetime import datetime, timezone
from typing import Any, Optional
import httpx


class GeminiGateway:
    """
    Configurable Google Gemini Research Gateway (Section 1-3 of Gemini Integration Spec):
    - Reads GEMINI_API_KEY and ATLAS_GEMINI_MODEL from server env only.
    - Never forwards private user portfolio/trade logs when ATLAS_GEMINI_PAID_TIER=false (Free Tier privacy rule).
    - Enforces daily request ceiling, monthly spend budget tracking, response cache, and 429/timeout fallback.
    """

    def __init__(self) -> None:
        self._cache: dict[str, tuple[float, dict]] = {}
        self._requests_today = 0
        self._last_day = datetime.now(timezone.utc).date()
        self._spent_usd_month = 0.0

    def config_status(self) -> dict:
        key = (os.getenv("GEMINI_API_KEY") or "").strip()
        model = os.getenv("ATLAS_GEMINI_MODEL") or "gemini-2.5-flash"
        paid_tier = os.getenv("ATLAS_GEMINI_PAID_TIER", "false").lower() == "true"
        daily_cap = int(os.getenv("ATLAS_GEMINI_DAILY_CAP", "100"))
        monthly_budget_usd = float(os.getenv("ATLAS_GEMINI_MONTHLY_BUDGET_USD", "10.0"))
        return {
            "configured": bool(key),
            "model": model,
            "paidTier": paid_tier,
            "searchGroundingEnabled": paid_tier and (os.getenv("ATLAS_GEMINI_SEARCH_GROUNDING", "false").lower() == "true"),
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
        # Conservative Flash-tier rate benchmark ($0.15 / 1M input, $0.60 / 1M output)
        usd = (in_tokens / 1_000_000.0) * 0.15 + (out_tokens / 1_000_000.0) * 0.60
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

        key = os.getenv("GEMINI_API_KEY", "").strip()
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{st['model']}:generateContent"
        prompt = (
            f"You are ATLAS Intelligence (strictly read-only financial analyst). Respond in language '{language}'. "
            "Use ONLY exact numbers present in the DATA PACK below; NEVER perform math or invent prices, targets, or buy/sell advice. "
            "Include these 7 headings: 1. Summary (3 lines), 2. Market Behaviour & Rule, 3. Coinciding Evidence, "
            "4. Internal Strength & Breadth, 5. Levels & Conditions, 6. Evidence Against & Missing Data, 7. Sources & Timestamp.\n\n"
            f"USER QUESTION: {query}\n\nDATA PACK:\n{repr(data_pack)[:7000]}"
        )
        try:
            async with httpx.AsyncClient(timeout=18.0) as client:
                resp = await client.post(
                    url,
                    params={"key": key},
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                )
            if resp.status_code == 429:
                return {"used": False, "reason": "Gemini HTTP 429 quota exceeded — fell back cleanly to tool output.", "text": None}
            resp.raise_for_status()
            body = resp.json()
            cands = body.get("candidates", [])
            txt = cands[0]["content"]["parts"][0]["text"] if cands else ""
            usage = body.get("usageMetadata", {})
            cost = self._estimate_cost(int(usage.get("promptTokenCount", 1200)), int(usage.get("candidatesTokenCount", 450)))
            self._requests_today += 1
            self._spent_usd_month += cost["usd"]
            out = {"used": True, "model": st["model"], "text": txt, "costEstimate": cost}
            self._cache[cache_key] = (time.time(), out)
            return out
        except Exception as exc:
            return {"used": False, "reason": f"Gemini offline/error ({exc}); fell back to verified tool facts.", "text": None}


gemini_gateway = GeminiGateway()
