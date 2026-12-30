import math
from datetime import datetime, timezone
from typing import AsyncIterator, Optional

from atlas_api.core.config import get_settings
from atlas_api.schemas import (
    CandlePayload,
    InstrumentSchema,
    MarketDataPoint,
    ProviderHealth,
    QuotePayload,
)
from atlas_providers.base.interface import MarketDataProvider, compute_freshness
from atlas_services.instruments.registry import instrument_registry


class SyntheticProvider(MarketDataProvider):
    """
    Deterministic seeded development/test provider.
    ALWAYS tagged dataType='SIMULATED'. Never masquerades as LIVE or real exchange data.
    """

    name = "synthetic"
    data_type = "SIMULATED"
    entitlement = "DEV_SYNTHETIC"
    is_private_only = False

    _BASE_PRICES = {
        "NSE:IDX:NIFTY50": 25000.0,
        "NSE:IDX:NIFTYBANK": 62000.0,
        "NSE:EQ:RELIANCE": 1200.0,
        "NSE:EQ:TCS": 2500.0,
        "NSE:EQ:HDFCBANK": 830.0,
    }

    def __init__(self, force_stale: Optional[bool] = None):
        self._subscriptions: set[str] = set()
        self._force_stale = force_stale

    def _is_stale(self) -> bool:
        if self._force_stale is not None:
            return self._force_stale
        return get_settings().simulate_stale_provider

    def _seed_series(self, instrument_id: str, bars: int = 80) -> list[CandlePayload]:
        base = self._BASE_PRICES.get(instrument_id, 1000.0)
        seed_offset = sum(ord(ch) for ch in instrument_id) % 17
        out: list[CandlePayload] = []
        price = base
        now = datetime(2026, 12, 29, 10, 0, 0, tzinfo=timezone.utc)
        for i in range(bars):
            idx = bars - 1 - i
            ts = datetime.fromtimestamp(now.timestamp() - idx * 86400, tz=timezone.utc)
            wave = math.sin((i + seed_offset) * 0.27) * 0.006 + math.cos((i + seed_offset) * 0.11) * 0.003
            o = round(price, 2)
            c = round(price * (1 + wave), 2)
            h = round(max(o, c) * (1 + 0.004), 2)
            l = round(min(o, c) * (1 - 0.004), 2)
            vol = int(100_000 + abs(math.sin(i + seed_offset)) * 450_000)
            out.append(
                CandlePayload(
                    timestamp=ts.isoformat(),
                    timestampIst=ts.isoformat(),
                    open=o,
                    high=h,
                    low=l,
                    close=c,
                    volume=vol,
                )
            )
            price = c
        return out

    async def get_quote(self, instrument_id: str) -> MarketDataPoint[QuotePayload]:
        rec = instrument_registry.get(instrument_id)
        if not rec:
            raise KeyError(f"Unknown instrument: {instrument_id}")
        candles = self._seed_series(rec["isin"], 3)
        prev = candles[-2]
        last = candles[-1]
        change = round(last.close - prev.close, 2)
        chg_pct = round((change / prev.close) * 100.0, 2)
        now_iso = datetime.now(timezone.utc).isoformat()
        return MarketDataPoint(
            instrumentId=rec["isin"],
            exchange="NSE",
            timestamp=last.timestamp,
            receivedAt=now_iso,
            source="ATLAS Deterministic Synthetic Engine (SIMULATED)",
            dataType="SIMULATED",
            freshness=compute_freshness(self._is_stale()),
            quality="VERIFIED",
            entitlement=self.entitlement,
            currency="INR",
            payload=QuotePayload(
                lastPrice=last.close,
                open=last.open,
                high=last.high,
                low=last.low,
                previousClose=prev.close,
                change=change,
                changePercent=chg_pct,
                volume=last.volume,
            ),
        )

    async def get_quotes(self, instrument_ids: list[str]) -> list[MarketDataPoint[QuotePayload]]:
        return [await self.get_quote(i) for i in instrument_ids]

    async def get_historical_data(
        self,
        instrument_id: str,
        timeframe: str = "1d",
        from_ts: Optional[str] = None,
        to_ts: Optional[str] = None,
    ) -> list[MarketDataPoint[CandlePayload]]:
        rec = instrument_registry.get(instrument_id)
        if not rec:
            raise KeyError(f"Unknown instrument: {instrument_id}")
        bars = self._seed_series(rec["isin"], 80)
        if from_ts:
            bars = [b for b in bars if b.timestamp >= from_ts]
        if to_ts:
            bars = [b for b in bars if b.timestamp <= to_ts]
        now_iso = datetime.now(timezone.utc).isoformat()
        return [
            MarketDataPoint(
                instrumentId=rec["isin"],
                exchange="NSE",
                timestamp=b.timestamp,
                receivedAt=now_iso,
                source="ATLAS Deterministic Synthetic Engine (SIMULATED)",
                dataType="SIMULATED",
                freshness=compute_freshness(self._is_stale()),
                quality="VERIFIED",
                entitlement=self.entitlement,
                currency="INR",
                timeframe=timeframe,
                payload=b,
            )
            for b in bars
        ]

    async def get_instruments(self) -> list[InstrumentSchema]:
        return [
            InstrumentSchema(
                instrumentId=r["isin"],
                exchange="NSE" if r.get("nseSymbol") else "BSE",
                symbol=r.get("symbol") or r["isin"],
                tradingSymbol=r.get("nseSymbol") or r.get("bseSymbol") or r["isin"],
                name=r["name"],
                instrumentType=r.get("instrumentType") or "EQ",
                lotSize=r.get("lotSize") or 1,
                tickSize=r.get("tickSize") or 0.05,
                currency="INR",
                sector=r.get("sector") or "Broad",
                status=r.get("status") or "ACTIVE",
            )
            for r in instrument_registry.list_all(limit=100)
        ]

    async def get_market_status(self) -> dict:
        return {
            "exchange": "NSE",
            "status": "SIMULATED",
            "dataType": "SIMULATED",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "note": "Synthetic development status",
        }

    async def get_option_chain(self, underlying: str, expiry: Optional[str] = None) -> dict:
        from atlas_services.derivatives.engine import build_theoretical_option_chain
        q = await self.get_quote(underlying)
        return build_theoretical_option_chain(
            underlying=q.instrumentId,
            spot=q.payload.lastPrice,
            annual_vol=0.1349,
            expiry=expiry or "2027-01-07",
            days_to_expiry=8,
            source="ATLAS Black-Scholes Theoretical Chain (SIMULATED)",
        )

    async def subscribe_quotes(self, instrument_ids: list[str]) -> AsyncIterator[MarketDataPoint[QuotePayload]]:
        self._subscriptions.update(instrument_ids)
        for q in await self.get_quotes(instrument_ids):
            yield q

    async def unsubscribe_quotes(self, instrument_ids: list[str]) -> None:
        self._subscriptions.difference_update(instrument_ids)

    async def health_check(self) -> ProviderHealth:
        return ProviderHealth(
            name=self.name,
            status="DEGRADED" if self._is_stale() else "OK",
            dataType="SIMULATED",
            freshness=compute_freshness(self._is_stale()),
            entitlement=self.entitlement,
            detail="Deterministic synthetic test feed (SIMULATED)",
        )
