from datetime import datetime, timezone
from typing import Any, Generic, Literal, Optional, TypeVar
from pydantic import BaseModel, Field

T = TypeVar("T")

DataType = Literal["LIVE", "DELAYED", "EOD", "HISTORICAL", "SIMULATED"]
Freshness = Literal["FRESH", "STALE", "UNKNOWN"]
Quality = Literal["VERIFIED", "PARTIAL", "UNVERIFIED"]
InstrumentType = Literal["EQ", "IDX", "FUT", "OPT", "ETF", "MACRO"]
ClaimType = Literal["FACT", "CALCULATION", "INTERPRETATION", "ASSUMPTION", "SCENARIO"]


class MarketDataPoint(BaseModel, Generic[T]):
    instrumentId: str
    exchange: str
    timestamp: str
    receivedAt: str
    source: str
    dataType: DataType
    freshness: Freshness
    quality: Quality
    entitlement: str
    currency: str = "INR"
    timeframe: Optional[str] = None
    payload: T


class InstrumentSchema(BaseModel):
    instrumentId: str
    exchange: str
    symbol: str
    tradingSymbol: str
    name: str
    instrumentType: InstrumentType
    sector: Optional[str] = None
    lotSize: int = 1
    tickSize: float = 0.05
    expiry: Optional[str] = None
    strike: Optional[float] = None
    optionType: Optional[Literal["CE", "PE"]] = None
    currency: str = "INR"
    status: str = "ACTIVE"


class QuotePayload(BaseModel):
    lastPrice: float
    open: float
    high: float
    low: float
    previousClose: float
    change: float
    changePercent: float
    volume: int
    bid: Optional[float] = None
    ask: Optional[float] = None


class CandlePayload(BaseModel):
    timestamp: str
    timestampIst: str
    open: float
    high: float
    low: float
    close: float
    volume: int


class QualityIssue(BaseModel):
    code: str
    severity: Literal["INFO", "WARN", "ERROR"]
    message: str
    timestamp: Optional[str] = None


class DataQualityReport(BaseModel):
    instrumentId: str
    totalRecords: int
    validRecords: int
    issues: list[QualityIssue] = Field(default_factory=list)
    quality: Quality


class IndicatorSeries(BaseModel):
    name: str
    period: str
    ready: bool
    insufficientReason: Optional[str] = None
    latest: Optional[Any] = None
    values: list[Optional[float]] = Field(default_factory=list)
    extra: dict[str, list[Any]] = Field(default_factory=dict)


class ProviderHealth(BaseModel):
    name: str
    status: Literal["OK", "DEGRADED", "UNAVAILABLE"]
    dataType: DataType
    freshness: Freshness
    entitlement: str
    detail: str
    checkedAt: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
