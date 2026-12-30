from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from typing import Optional
from atlas_api.schemas import (
    CandlePayload,
    DataType,
    Freshness,
    InstrumentSchema,
    MarketDataPoint,
    ProviderHealth,
    QuotePayload,
)


class MarketDataProvider(ABC):
    """Mandatory provider adapter contract (Section 5.5)."""

    name: str
    data_type: DataType
    entitlement: str
    is_private_only: bool = False

    @abstractmethod
    async def get_quote(self, instrument_id: str) -> MarketDataPoint[QuotePayload]:
        ...

    @abstractmethod
    async def get_quotes(self, instrument_ids: list[str]) -> list[MarketDataPoint[QuotePayload]]:
        ...

    @abstractmethod
    async def get_historical_data(
        self,
        instrument_id: str,
        timeframe: str = "1d",
        from_ts: Optional[str] = None,
        to_ts: Optional[str] = None,
    ) -> list[MarketDataPoint[CandlePayload]]:
        ...

    @abstractmethod
    async def get_instruments(self) -> list[InstrumentSchema]:
        ...

    @abstractmethod
    async def get_market_status(self) -> dict:
        ...

    @abstractmethod
    async def get_option_chain(self, underlying: str, expiry: Optional[str] = None) -> dict:
        ...

    @abstractmethod
    async def subscribe_quotes(self, instrument_ids: list[str]) -> AsyncIterator[MarketDataPoint[QuotePayload]]:
        ...

    @abstractmethod
    async def unsubscribe_quotes(self, instrument_ids: list[str]) -> None:
        ...

    @abstractmethod
    async def health_check(self) -> ProviderHealth:
        ...


def compute_freshness(is_stale_flag: bool = False, known: bool = True) -> Freshness:
    if not known:
        return "UNKNOWN"
    return "STALE" if is_stale_flag else "FRESH"
