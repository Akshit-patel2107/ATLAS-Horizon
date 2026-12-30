import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from atlas_api.core.config import get_settings
from atlas_api.core.security import enforce_csv_upload_bounds
from atlas_api.schemas import CandlePayload, InstrumentSchema
from atlas_providers.amfi.provider import fetch_amfi_navs
from atlas_providers.base.registry import provider_registry
from atlas_providers.news.rss_provider import fetch_financial_news
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry
from atlas_services.instruments.security_master import security_master
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline
from atlas_services.market_data.quality import data_quality_engine

router = APIRouter(prefix="/api/v1", tags=["market"])


def _check_public_mode(provider: Optional[str] = None) -> None:
    settings = get_settings()
    if settings.public_mode and (provider or settings.primary_provider).lower() != "synthetic":
        raise HTTPException(
            status_code=403,
            detail="Exchange market data is hidden in Public Mode until a commercial licence is held. Switch to Personal Mode or Synthetic sample data.",
        )


class ModeReq(BaseModel):
    publicMode: bool


@router.get("/mode")
async def get_mode():
    s = get_settings()
    return {"publicMode": s.public_mode, "primaryProvider": s.primary_provider}


@router.post("/mode")
async def set_mode(req: ModeReq):
    s = get_settings()
    s.public_mode = req.publicMode
    return {"publicMode": s.public_mode}


@router.get("/search")
async def fast_search(q: str = "", limit: int = Query(default=25, ge=1, le=100), type: Optional[str] = None):
    _check_public_mode()
    return security_master.search(q, limit=limit, instrument_type=type)


@router.get("/instruments", response_model=list[InstrumentSchema])
async def list_instruments(q: Optional[str] = None, type: Optional[str] = None):
    _check_public_mode()
    if q:
        return instrument_registry.search(q)
    return instrument_registry.list_all(type)


@router.get("/instruments/{instrument_id:path}/peers", response_model=list[InstrumentSchema])
async def list_peers(instrument_id: str):
    _check_public_mode()
    return instrument_registry.peers_for(instrument_id)


@router.get("/universe")
async def market_universe(segment: Optional[str] = None, limit: int = Query(default=250, ge=10, le=1500)):
    _check_public_mode()
    con = bhavcopy_pipeline._connect()
    try:
        bhavcopy_pipeline.ensure_schema(con)
        latest = con.execute("SELECT MAX(trade_date) FROM daily_bars WHERE exchange = 'NSE'").fetchone()[0]
        if not latest:
            return {"tradeDate": None, "count": 0, "items": []}
        sql = """
            SELECT d.isin, sm.nse_symbol, sm.bse_code, sm.name, sm.sector, sm.segment,
                   d.close, d.prev_close, d.volume, d.turnover_inr, d.deliv_pct, sm.has_fno
            FROM daily_bars d
            JOIN security_master sm ON d.isin = sm.isin
            WHERE d.exchange = 'NSE' AND d.trade_date = ?
        """
        params: list = [latest]
        if segment:
            sql += " AND sm.segment = ?"
            params.append(segment.upper())
        sql += " ORDER BY d.turnover_inr DESC LIMIT ?"
        params.append(limit)
        rows = con.execute(sql, params).fetchall()
        return {
            "tradeDate": latest,
            "dataType": "EOD",
            "source": f"NSE UDiFF Cash & Delivery Bhavcopy ({latest})",
            "count": len(rows),
            "items": [
                {
                    "isin": r[0],
                    "symbol": r[1] or r[0],
                    "bseCode": r[2],
                    "name": r[3],
                    "sector": r[4],
                    "segment": r[5],
                    "close": float(r[6]),
                    "changePercent": round(((r[6] - r[7]) / r[7]) * 100.0, 2) if r[7] else 0.0,
                    "volume": int(r[8]),
                    "turnoverCr": round(float(r[9]) / 1e7, 2),
                    "deliveryPct": float(r[10] or 0.0),
                    "hasFno": bool(r[11]),
                }
                for r in rows
            ],
        }
    finally:
        con.close()


@router.get("/market/quote/{instrument_id:path}")
async def get_quote(instrument_id: str, provider: Optional[str] = Query(default=None)):
    _check_public_mode(provider)
    try:
        prov = provider_registry.get(provider)
        return (await prov.get_quote(instrument_id)).model_dump()
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Provider error: {exc}") from exc


@router.get("/market/candles/{instrument_id:path}")
async def get_candles(
    instrument_id: str,
    timeframe: str = Query(default="1d", pattern="^(1d|5m)$"),
    limit: int = Query(default=120, ge=1, le=500),
    adjusted: bool = Query(default=True),
    provider: Optional[str] = Query(default=None),
):
    _check_public_mode(provider)
    try:
        prov = provider_registry.get(provider)
        if hasattr(prov, "get_historical_data"):
            try:
                pts = await prov.get_historical_data(instrument_id, timeframe=timeframe, adjusted=adjusted)  # type: ignore[call-arg]
            except TypeError:
                pts = await prov.get_historical_data(instrument_id, timeframe=timeframe)
        if limit and len(pts) > limit:
            pts = pts[-limit:]
        raw_candles = [p.payload for p in pts]
        allow_zero_vol = timeframe == "5m" or ":IDX:" in instrument_id or instrument_id.startswith("IDX:")
        cleaned, report = data_quality_engine.validate_candles(instrument_id, raw_candles, allow_zero_volume=allow_zero_vol)
        return {
            "instrumentId": instrument_id,
            "timeframe": timeframe,
            "adjusted": adjusted,
            "source": pts[-1].source if pts else prov.name,
            "dataType": pts[-1].dataType if pts else prov.data_type,
            "freshness": pts[-1].freshness if pts else "UNKNOWN",
            "entitlement": pts[-1].entitlement if pts else prov.entitlement,
            "currency": pts[-1].currency if pts else "INR",
            "candles": [c.model_dump() for c in cleaned],
            "qualityReport": report.model_dump(),
        }
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except (KeyError, FileNotFoundError) as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/replay/{instrument_id:path}")
async def replay_candles(instrument_id: str, as_of_date: str = Query(..., description="Strict server cutoff YYYY-MM-DD")):
    """
    Server-enforced Replay endpoint: strictly excludes any bar with date > as_of_date
    so future candles never leave the server.
    """
    _check_public_mode()
    prov = provider_registry.get("bhavcopy")
    pts = await prov.get_historical_data(instrument_id, timeframe="1d")
    visible = [p.payload.model_dump() for p in pts if p.payload.timestamp[:10] <= as_of_date]
    all_dates = [p.payload.timestamp[:10] for p in pts]
    return {
        "instrumentId": instrument_id,
        "asOfDate": as_of_date,
        "availableDates": all_dates,
        "candles": visible,
        "futureBlocked": True,
        "dataType": "EOD",
        "source": pts[-1].source if pts else "NSE/BSE UDiFF Bhavcopy",
    }


@router.get("/market/indicators/{instrument_id:path}")
async def get_indicators(
    instrument_id: str,
    timeframe: str = Query(default="1d", pattern="^(1d|5m)$"),
    limit: int = Query(default=120, ge=1, le=500),
    provider: Optional[str] = Query(default=None),
):
    _check_public_mode(provider)
    try:
        prov = provider_registry.get(provider)
        pts = await prov.get_historical_data(instrument_id, timeframe=timeframe)
        if limit and len(pts) > limit:
            pts = pts[-limit:]
        candles = [p.payload for p in pts]
        bench_pts = await prov.get_historical_data("NIFTY 50", timeframe="1d")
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
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/amfi/nav")
async def get_amfi_navs(q: str = "", limit: int = Query(default=30, ge=1, le=100)):
    return await fetch_amfi_navs(query=q, limit=limit)


@router.get("/news")
async def get_news(q: str = "", limit: int = Query(default=20, ge=1, le=50)):
    return await fetch_financial_news(query=q, limit=limit)


@router.get("/data-health")
async def get_data_health():
    con = bhavcopy_pipeline._connect()
    try:
        bhavcopy_pipeline.ensure_schema(con)
        report = dict(bhavcopy_pipeline._last_report) if bhavcopy_pipeline._last_report else {}
        if not report:
            report = {
                "security_master": con.execute("SELECT COUNT(*) FROM security_master").fetchone()[0],
                "daily_bars": con.execute("SELECT COUNT(*) FROM daily_bars").fetchone()[0],
                "index_bars": con.execute("SELECT COUNT(*) FROM index_bars").fetchone()[0],
                "fo_snapshots": con.execute("SELECT COUNT(*) FROM fo_snapshots").fetchone()[0],
                "quarantined": 0,
                "nse_bse_mismatches": 0,
                "mismatch_samples": [],
            }
        latest_cm = con.execute("SELECT MAX(trade_date) FROM daily_bars").fetchone()[0]
        latest_idx = con.execute("SELECT MAX(trade_date) FROM index_bars").fetchone()[0]
        return {
            "status": "OK" if report.get("security_master", 0) > 0 else "EMPTY",
            "publicMode": get_settings().public_mode,
            "latestBhavcopyDate": latest_cm,
            "latestIndexDate": latest_idx,
            "counts": report,
        }
    finally:
        con.close()


@router.post("/data-health/refresh")
async def refresh_data_health():
    return bhavcopy_pipeline.ingest_all()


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
