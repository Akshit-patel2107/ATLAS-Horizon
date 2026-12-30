import csv
from datetime import datetime, timezone
from pathlib import Path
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


class CSVHistoricalProvider(MarketDataProvider):
    """
    Reads attributed historical NSE/Global CSV datasets shipped in data/historical/
    (and user-imported CSV series). Always tagged HISTORICAL with exact source attribution.
    """

    name = "csv"
    data_type = "HISTORICAL"
    entitlement = "PUBLIC_HISTORICAL_CSV"
    is_private_only = False

    def __init__(self, historical_dir: Optional[str] = None, force_stale: Optional[bool] = None):
        self.historical_dir = Path(historical_dir or get_settings().historical_dir)
        self._force_stale = force_stale
        self._subscriptions: set[str] = set()

    def _is_stale(self) -> bool:
        if self._force_stale is not None:
            return self._force_stale
        return get_settings().simulate_stale_provider

    def _load_csv_rows(self, slug: str) -> list[dict]:
        path = self.historical_dir / f"{slug}.csv"
        if not path.exists():
            raise FileNotFoundError(f"Historical CSV not found for {slug}: {path}")
        with path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            return list(reader)

    async def get_quote(self, instrument_id: str) -> MarketDataPoint[QuotePayload]:
        rec = instrument_registry.get(instrument_id)
        if not rec:
            raise KeyError(f"Unknown instrument: {instrument_id}")
        rows = self._load_csv_rows(rec.csv_slug)
        if len(rows) < 2:
            raise ValueError(f"Insufficient CSV rows for {instrument_id}")
        # Use completed bars (if last row has volume==0 on index daily while prior has volume, keep it honestly as latest captured bar)
        last = rows[-1]
        prev = rows[-2]
        last_close = float(last["close"])
        prev_close = float(prev["close"])
        change = round(last_close - prev_close, 4)
        chg_pct = round((change / prev_close) * 100.0, 2) if prev_close else 0.0
        now_iso = datetime.now(timezone.utc).isoformat()
        return MarketDataPoint(
            instrumentId=rec.instrument_id,
            exchange=rec.exchange,
            timestamp=last["timestamp_utc"],
            receivedAt=now_iso,
            source=last.get("source") or f"Attributed CSV ({rec.csv_slug}.csv)",
            dataType="HISTORICAL",
            freshness=compute_freshness(self._is_stale()),
            quality="VERIFIED",
            entitlement=self.entitlement,
            currency=rec.currency,
            payload=QuotePayload(
                lastPrice=last_close,
                open=float(last["open"]),
                high=float(last["high"]),
                low=float(last["low"]),
                previousClose=prev_close,
                change=change,
                changePercent=chg_pct,
                volume=int(float(last.get("volume") or 0)),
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
        slug = f"{rec.csv_slug}_5M" if timeframe == "5m" and (self.historical_dir / f"{rec.csv_slug}_5M.csv").exists() else rec.csv_slug
        rows = self._load_csv_rows(slug)
        now_iso = datetime.now(timezone.utc).isoformat()
        points: list[MarketDataPoint[CandlePayload]] = []
        for r in rows:
            ts = r["timestamp_utc"]
            if from_ts and ts < from_ts:
                continue
            if to_ts and ts > to_ts:
                continue
            points.append(
                MarketDataPoint(
                    instrumentId=rec.instrument_id,
                    exchange=rec.exchange,
                    timestamp=ts,
                    receivedAt=now_iso,
                    source=r.get("source") or f"Attributed CSV ({slug}.csv)",
                    dataType="HISTORICAL",
                    freshness=compute_freshness(self._is_stale()),
                    quality="VERIFIED",
                    entitlement=self.entitlement,
                    currency=rec.currency,
                    timeframe=timeframe,
                    payload=CandlePayload(
                        timestamp=ts,
                        timestampIst=r["timestamp_ist"],
                        open=float(r["open"]),
                        high=float(r["high"]),
                        low=float(r["low"]),
                        close=float(r["close"]),
                        volume=int(float(r.get("volume") or 0)),
                    ),
                )
            )
        return points

    async def get_instruments(self) -> list[InstrumentSchema]:
        return [r.to_schema() for r in instrument_registry.list_all()]

    async def get_market_status(self) -> dict:
        return {
            "exchange": "NSE",
            "status": "HISTORICAL_ARCHIVE",
            "dataType": "HISTORICAL",
            "lastSessionDateIst": "2026-12-29",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "note": "Attributed historical NSE session archive",
        }

    async def get_option_chain(self, underlying: str, expiry: Optional[str] = None) -> dict:
        from atlas_services.derivatives.engine import build_theoretical_option_chain
        q = await self.get_quote(underlying)
        vix_pct = 13.4875
        try:
            vix_q = await self.get_quote("NSE:IDX:INDIAVIX")
            vix_pct = vix_q.payload.lastPrice
        except Exception:
            pass
        return build_theoretical_option_chain(
            underlying=q.instrumentId,
            spot=q.payload.lastPrice,
            annual_vol=vix_pct / 100.0,
            expiry=expiry or "2027-01-07",
            days_to_expiry=8,
            source=f"ATLAS Black-Scholes Theoretical Chain anchored to {q.instrumentId} ({q.timestamp}) & India VIX",
        )

    async def subscribe_quotes(self, instrument_ids: list[str]) -> AsyncIterator[MarketDataPoint[QuotePayload]]:
        self._subscriptions.update(instrument_ids)
        for q in await self.get_quotes(instrument_ids):
            yield q

    async def unsubscribe_quotes(self, instrument_ids: list[str]) -> None:
        self._subscriptions.difference_update(instrument_ids)

    async def health_check(self) -> ProviderHealth:
        exists = (self.historical_dir / "NIFTY50.csv").exists()
        return ProviderHealth(
            name=self.name,
            status="DEGRADED" if self._is_stale() else ("OK" if exists else "UNAVAILABLE"),
            dataType="HISTORICAL",
            freshness=compute_freshness(self._is_stale(), known=exists),
            entitlement=self.entitlement,
            detail="Attributed historical CSV archive (data/historical)",
        )
