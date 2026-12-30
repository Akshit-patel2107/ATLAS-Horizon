import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, File, HTTPException, Query, UploadFile

from atlas_api.core.security import enforce_csv_upload_bounds
from atlas_api.schemas import CandlePayload, InstrumentSchema, MarketDataPoint
from atlas_providers.base.registry import provider_registry
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry
from atlas_services.market_data.quality import data_quality_engine

router = APIRouter(prefix="/api/v1", tags=["market"])


@router.get("/instruments", response_model=list[InstrumentSchema])
async def list_instruments(q: Optional[str] = None, type: Optional[str] = None):
    if q:
        recs = instrument_registry.search(q)
    else:
        recs = instrument_registry.list_all(type)  # type: ignore[arg-type]
    return [r.to_schema() for r in recs]


@router.get("/instruments/{instrument_id:path}/peers", response_model=list[InstrumentSchema])
async def list_peers(instrument_id: str):
    return [r.to_schema() for r in instrument_registry.peers_for(instrument_id)]


@router.get("/market/quote/{instrument_id:path}")
async def get_quote(instrument_id: str, provider: Optional[str] = Query(default=None)):
    try:
        prov = provider_registry.get(provider)
        return (await prov.get_quote(instrument_id)).model_dump()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Provider error: {exc}") from exc


@router.get("/market/candles/{instrument_id:path}")
async def get_candles(
    instrument_id: str,
    timeframe: str = Query(default="1d", pattern="^(1d|5m)$"),
    limit: int = Query(default=120, ge=1, le=500),
    provider: Optional[str] = Query(default=None),
):
    try:
        prov = provider_registry.get(provider)
        pts = await prov.get_historical_data(instrument_id, timeframe=timeframe)
        if limit and len(pts) > limit:
            pts = pts[-limit:]
        raw_candles = [p.payload for p in pts]
        allow_zero_vol = timeframe == "5m" or ":IDX:" in instrument_id or instrument_id.startswith("GLOBAL:")
        cleaned, report = data_quality_engine.validate_candles(instrument_id, raw_candles, allow_zero_volume=allow_zero_vol)
        return {
            "instrumentId": instrument_id,
            "timeframe": timeframe,
            "source": pts[-1].source if pts else prov.name,
            "dataType": pts[-1].dataType if pts else prov.data_type,
            "freshness": pts[-1].freshness if pts else "UNKNOWN",
            "entitlement": pts[-1].entitlement if pts else prov.entitlement,
            "currency": pts[-1].currency if pts else "INR",
            "candles": [c.model_dump() for c in cleaned],
            "qualityReport": report.model_dump(),
        }
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/market/indicators/{instrument_id:path}")
async def get_indicators(
    instrument_id: str,
    timeframe: str = Query(default="1d", pattern="^(1d|5m)$"),
    limit: int = Query(default=120, ge=1, le=500),
    provider: Optional[str] = Query(default=None),
):
    try:
        prov = provider_registry.get(provider)
        pts = await prov.get_historical_data(instrument_id, timeframe=timeframe)
        if limit and len(pts) > limit:
            pts = pts[-limit:]
        candles = [p.payload for p in pts]
        bench_pts = await prov.get_historical_data("NSE:IDX:NIFTY50", timeframe="1d")
        bench_candles = [b.payload for b in bench_pts[-len(candles):]] if timeframe == "1d" else None
        ind = compute_all_indicators(candles, benchmark_candles=bench_candles)
        return {
            "instrumentId": instrument_id,
            "timeframe": timeframe,
            "barsCount": len(candles),
            "dataType": pts[-1].dataType if pts else prov.data_type,
            "freshness": pts[-1].freshness if pts else "UNKNOWN",
            "source": pts[-1].source if pts else prov.name,
            "indicators": {k: v.model_dump() for k, v in ind.items()},
        }
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/market/csv/inspect")
async def inspect_uploaded_csv(file: UploadFile = File(...), instrument_id: str = "USER:CSV:UPLOAD"):
    raw = await file.read()
    text = enforce_csv_upload_bounds(raw)
    reader = csv.DictReader(io.StringIO(text))
    candles: list[CandlePayload] = []
    for row in reader:
        ts = row.get("timestamp_utc") or row.get("timestamp") or row.get("date")
        if not ts:
            continue
        candles.append(
            CandlePayload(
                timestamp=ts,
                timestampIst=row.get("timestamp_ist") or ts,
                open=float(row["open"]),
                high=float(row["high"]),
                low=float(row["low"]),
                close=float(row["close"]),
                volume=int(float(row.get("volume") or 0)),
            )
        )
    cleaned, report = data_quality_engine.validate_candles(instrument_id, candles, allow_zero_volume=True)
    return {
        "instrumentId": instrument_id,
        "dataType": "HISTORICAL",
        "source": f"User CSV Upload ({file.filename})",
        "receivedAt": datetime.now(timezone.utc).isoformat(),
        "candlesCount": len(cleaned),
        "qualityReport": report.model_dump(),
        "sample": [c.model_dump() for c in cleaned[-10:]],
    }
