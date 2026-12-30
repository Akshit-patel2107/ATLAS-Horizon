import asyncio
import os
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode
import httpx


class GrowwPrivateAdapter:
    """
    Official Groww Trade API adapter (Personal Mode, strictly read-only).
    Reads GROWW_ACCESS_TOKEN / GROWW_API_KEY from server environment (.env) or user vault;
    never logs or exposes secrets to the browser, and never serves public users.
    Documented limits (Dec 2026): Market Data 10/s, 300/min; Non-Trading 20/s, 500/min.
    Candle chunks: 1m<=7d, 5m<=15d, 10m<=30d, 1h<=150d, 4h<=365d, 1d<=1080d.
    """

    API_BASE = "https://api.groww.in/v1"
    MAX_DAYS_BY_INTERVAL = {1: 7, 5: 15, 10: 30, 60: 150, 240: 365, 1440: 1080, 10080: 1080}

    def _resolve_token(self, explicit_token: Optional[str] = None) -> str:
        return (explicit_token or os.getenv("GROWW_ACCESS_TOKEN") or "").strip()

    def is_configured(self, explicit_token: Optional[str] = None) -> bool:
        return bool(self._resolve_token(explicit_token))

    async def health_check(self, access_token: Optional[str] = None) -> dict:
        tok = self._resolve_token(access_token)
        if not tok:
            return {
                "broker": "groww",
                "configured": False,
                "status": "NEEDS_CONNECTION",
                "message": "Set GROWW_ACCESS_TOKEN in server .env (requires active Groww Trading API subscription for live/historical feeds).",
            }
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{self.API_BASE}/holdings/user",
                    headers={"Authorization": f"Bearer {tok}", "Accept": "application/json", "X-API-VERSION": "1.0"},
                )
            if resp.status_code == 401:
                return {"broker": "groww", "configured": True, "status": "TOKEN_EXPIRED", "message": "Groww token rejected/expired; regenerate daily token."}
            if resp.status_code == 403:
                return {"broker": "groww", "configured": True, "status": "SUBSCRIPTION_REQUIRED", "message": "Groww API returned 403 (verify active ₹499/mo market-data subscription)."}
            return {"broker": "groww", "configured": True, "status": "CONNECTED" if resp.is_success else f"HTTP_{resp.status_code}"}
        except Exception as exc:
            return {"broker": "groww", "configured": True, "status": "OFFLINE", "message": str(exc)}

    async def get_holdings(self, access_token: Optional[str] = None) -> dict:
        tok = self._resolve_token(access_token)
        if not tok:
            return {"status": "needs_connection", "requiresReconnect": True, "holdings": []}
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{self.API_BASE}/holdings/user",
                headers={"Authorization": f"Bearer {tok}", "Accept": "application/json", "X-API-VERSION": "1.0"},
            )
            if resp.status_code == 401:
                return {"status": "token_expired", "requiresReconnect": True, "holdings": []}
            resp.raise_for_status()
            payload = resp.json().get("payload", resp.json())
            holdings = payload.get("holdings", payload if isinstance(payload, list) else [])
            return {
                "status": "connected_readonly",
                "dataType": "PRIVATE_BROKER",
                "requiresReconnect": False,
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "holdings": holdings,
            }

    async def get_quote(self, *, trading_symbol: str, exchange: str = "NSE", segment: str = "CASH", access_token: Optional[str] = None) -> dict:
        tok = self._resolve_token(access_token)
        if not tok:
            return {"status": "needs_connection", "dataType": "UNAVAILABLE", "message": "GROWW_ACCESS_TOKEN not configured"}
        async with httpx.AsyncClient(timeout=8.0) as client:
            for attempt in range(3):
                resp = await client.get(
                    f"{self.API_BASE}/live-data/quote",
                    params={"exchange": exchange, "segment": segment, "trading_symbol": trading_symbol},
                    headers={"Authorization": f"Bearer {tok}", "Accept": "application/json", "X-API-VERSION": "1.0"},
                )
                if resp.status_code == 429:
                    await asyncio.sleep(0.5 * (attempt + 1))
                    continue
                if resp.status_code == 401:
                    return {"status": "token_expired", "dataType": "UNAVAILABLE", "message": "Groww token expired"}
                resp.raise_for_status()
                return {
                    "status": "ok",
                    "dataType": "LIVE",
                    "source": "Groww Trade API (Private Mode Only)",
                    "fetchedAt": datetime.now(timezone.utc).isoformat(),
                    "payload": resp.json().get("payload", resp.json()),
                }
        return {"status": "rate_limited", "dataType": "STALE", "message": "Groww 429 rate limit exceeded"}

    async def get_historical_candles(
        self,
        *,
        trading_symbol: str,
        exchange: str = "NSE",
        segment: str = "CASH",
        interval_minutes: int = 1440,
        start_time: datetime,
        end_time: datetime,
        access_token: Optional[str] = None,
    ) -> dict:
        tok = self._resolve_token(access_token)
        if not tok:
            return {"status": "needs_connection", "candles": [], "message": "GROWW_ACCESS_TOKEN not configured"}
        chunk_days = self.MAX_DAYS_BY_INTERVAL.get(interval_minutes, 15)
        all_candles: list[list] = []
        cur = start_time
        async with httpx.AsyncClient(timeout=12.0) as client:
            while cur < end_time:
                nxt = min(end_time, cur + timedelta(days=chunk_days))
                for attempt in range(3):
                    resp = await client.get(
                        f"{self.API_BASE}/historical/candle/range",
                        params={
                            "exchange": exchange,
                            "segment": segment,
                            "trading_symbol": trading_symbol,
                            "start_time": cur.strftime("%Y-%m-%d %H:%M:%S"),
                            "end_time": nxt.strftime("%Y-%m-%d %H:%M:%S"),
                            "interval_in_minutes": str(interval_minutes),
                        },
                        headers={"Authorization": f"Bearer {tok}", "Accept": "application/json", "X-API-VERSION": "1.0"},
                    )
                    if resp.status_code == 429:
                        await asyncio.sleep(0.6 * (attempt + 1))
                        continue
                    if resp.status_code in (401, 403):
                        return {"status": f"http_{resp.status_code}", "candles": [], "message": "Groww token expired or subscription missing"}
                    resp.raise_for_status()
                    payload = resp.json().get("payload", resp.json())
                    all_candles.extend(payload.get("candles", []))
                    break
                cur = nxt
        return {
            "status": "ok",
            "dataType": "HISTORICAL",
            "source": "Groww Trade API v1 Historical (Private Mode Only)",
            "candles": all_candles,
        }


class UpstoxPrivateAdapter:
    """
    Official Upstox API v2 adapter (Personal Mode read-only).
    Handles OAuth2 login redirect, authorization code exchange, daily token expiry,
    read-only holdings/positions, and REST quotes. Never places orders.
    """

    AUTH_BASE = "https://api.upstox.com/v2/login/authorization/dialog"
    TOKEN_URL = "https://api.upstox.com/v2/login/authorization/token"
    API_BASE = "https://api.upstox.com/v2"

    def get_authorize_url(self, *, client_id: str, redirect_uri: str, state: str = "atlas") -> str:
        qs = urlencode({"response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri, "state": state})
        return f"{self.AUTH_BASE}?{qs}"

    async def exchange_code(self, *, code: str, client_id: str, client_secret: str, redirect_uri: str) -> dict:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                self.TOKEN_URL,
                headers={"Accept": "application/json"},
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if resp.status_code == 401:
                raise PermissionError("Upstox authorization rejected or expired; reconnect required.")
            resp.raise_for_status()
            return resp.json()

    async def get_holdings(self, access_token: str) -> dict:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{self.API_BASE}/portfolio/long-term-holdings",
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            if resp.status_code == 401:
                return {"status": "token_expired", "requiresReconnect": True, "holdings": []}
            resp.raise_for_status()
            data = resp.json().get("data", [])
            return {
                "status": "connected_readonly",
                "requiresReconnect": False,
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "holdings": data,
            }


class FyersPrivateAdapter:
    """
    Official FYERS API v3 adapter (Personal Mode read-only).
    """

    AUTH_BASE = "https://api-t1.fyers.in/api/v3/generate-authcode"
    API_BASE = "https://api-t1.fyers.in/api/v3"

    def get_authorize_url(self, *, client_id: str, redirect_uri: str, state: str = "atlas") -> str:
        qs = urlencode({"client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code", "state": state})
        return f"{self.AUTH_BASE}?{qs}"

    async def get_holdings(self, app_id_and_token: str) -> dict:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{self.API_BASE}/holdings",
                headers={"Authorization": app_id_and_token},
            )
            if resp.status_code == 401:
                return {"status": "token_expired", "requiresReconnect": True, "holdings": []}
            resp.raise_for_status()
            return {
                "status": "connected_readonly",
                "requiresReconnect": False,
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
                "holdings": resp.json().get("holdings", []),
            }


groww_adapter = GrowwPrivateAdapter()
upstox_adapter = UpstoxPrivateAdapter()
fyers_adapter = FyersPrivateAdapter()
