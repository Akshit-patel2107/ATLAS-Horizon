from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlencode
import httpx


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


upstox_adapter = UpstoxPrivateAdapter()
fyers_adapter = FyersPrivateAdapter()
