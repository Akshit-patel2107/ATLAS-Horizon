from pathlib import Path
from typing import Any, Literal, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.config import ROOT_DIR
from atlas_api.core.security import enforce_csv_upload_bounds, get_current_user
from atlas_infra.database.models import SavedScreen, User
from atlas_infra.database.session import get_db
from atlas_providers.base.registry import provider_registry
from atlas_services.analytics.market_intel import compute_market_intelligence
from atlas_services.backtesting.engine import run_backtest
from atlas_services.derivatives.csv_import import parse_option_chain_csv
from atlas_services.derivatives.engine import evaluate_option_strategy
from atlas_services.fundamentals.csv_import import parse_fundamentals_csv
from atlas_services.fundamentals.engine import FinancialStatementInput, compute_company_ratios, get_company_fundamentals_status
from atlas_services.scanners.engine import run_radar_scan

router = APIRouter(prefix="/api/v1", tags=["analytics-derivatives-research"])


class ScannerReq(BaseModel):
    conditionTree: Optional[dict[str, Any]] = None
    provider: Optional[str] = None


class SaveScreenReq(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    conditionTree: dict[str, Any]
    alertEnabled: bool = False


class OptionStrategyReq(BaseModel):
    spot: float = Field(gt=0)
    lotSize: int = Field(default=75, ge=1)
    daysToExpiry: int = Field(default=8, ge=1, le=365)
    vol: float = Field(default=0.135, gt=0, le=3.0)
    legs: list[dict[str, Any]]


class BacktestReq(BaseModel):
    instrumentId: str = "NSE:IDX:NIFTY50"
    strategy: Literal["ema_crossover", "rsi_mean_reversion", "breakout_20"] = "ema_crossover"
    timeframe: str = "1d"
    initialCapital: float = Field(default=1_000_000.0, gt=0)
    transactionCostBps: Optional[float] = Field(default=None, ge=0, le=200)
    slippageBps: Optional[float] = Field(default=None, ge=0, le=200)
    provider: Optional[str] = None


@router.get("/market/intelligence")
async def market_intelligence(provider: Optional[str] = Query(default=None)):
    try:
        provider_registry.get(provider)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return await compute_market_intelligence(provider)


@router.post("/scanners/run")
async def run_scanner(req: ScannerReq):
    try:
        provider_registry.get(req.provider)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    hits = await run_radar_scan(req.conditionTree, provider_name=req.provider)
    return {"count": len(hits), "hits": hits}


@router.post("/scanners/saved", status_code=201)
async def save_screen(req: SaveScreenReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    import json
    row = SavedScreen(
        user_id=user.id,
        name=req.name,
        condition_json=json.dumps(req.conditionTree),
        alert_enabled=req.alertEnabled,
    )
    db.add(row)
    await db.commit()
    return {"id": row.id, "name": row.name, "alertEnabled": row.alert_enabled}


@router.get("/scanners/saved")
async def list_saved_screens(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    import json
    res = await db.execute(select(SavedScreen).where(SavedScreen.user_id == user.id))
    return [
        {"id": r.id, "name": r.name, "conditionTree": json.loads(r.condition_json), "alertEnabled": r.alert_enabled}
        for r in res.scalars().all()
    ]


@router.get("/derivatives/chain/{underlying:path}")
async def get_option_chain(underlying: str, expiry: Optional[str] = None, provider: Optional[str] = None):
    try:
        prov = provider_registry.get(provider)
        return await prov.get_option_chain(underlying, expiry=expiry)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.post("/derivatives/import-csv")
async def import_option_chain_csv(file: UploadFile = File(...)):
    raw = await file.read()
    text = enforce_csv_upload_bounds(raw)
    try:
        return parse_option_chain_csv(text, filename=file.filename or "option_chain.csv")
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid option chain CSV: {exc}") from exc


@router.post("/derivatives/load-sample")
async def load_sample_option_chain():
    sample_path = Path(ROOT_DIR) / "data" / "examples" / "option_chain_nifty_sample.csv"
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail="Sample option chain CSV fixture missing")
    return parse_option_chain_csv(sample_path.read_text(encoding="utf-8"), filename=sample_path.name)


@router.post("/derivatives/strategy")
async def evaluate_strategy(req: OptionStrategyReq):
    try:
        return evaluate_option_strategy(
            spot=req.spot,
            legs=req.legs,
            lot_size=req.lotSize,
            days_to_expiry=req.daysToExpiry,
            vol=req.vol,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/fundamentals/{instrument_id:path}")
async def get_fundamentals(instrument_id: str):
    return get_company_fundamentals_status(instrument_id)


@router.post("/fundamentals/compute")
async def compute_fundamentals(stmt: FinancialStatementInput):
    return compute_company_ratios(stmt)


@router.post("/fundamentals/import-csv")
async def import_fundamentals_csv(file: UploadFile = File(...)):
    raw = await file.read()
    text = enforce_csv_upload_bounds(raw)
    try:
        return parse_fundamentals_csv(text, filename=file.filename or "fundamentals.csv")
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid fundamentals CSV: {exc}") from exc


@router.post("/fundamentals/load-sample")
async def load_sample_fundamentals():
    sample_path = Path(ROOT_DIR) / "data" / "examples" / "fundamentals_sample.csv"
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail="Sample fundamentals CSV fixture missing")
    return parse_fundamentals_csv(sample_path.read_text(encoding="utf-8"), filename=sample_path.name)


@router.post("/backtest/run")
async def execute_backtest(req: BacktestReq):
    try:
        prov = provider_registry.get(req.provider)
        pts = await prov.get_historical_data(req.instrumentId, req.timeframe)
        if len(pts) < 30:
            raise ValueError(
                f"Stored {prov.name} archive has {len(pts)} sessions for {req.instrumentId}; "
                "causal backtest requires >= 30 sessions (no silent mock fallback). Import extended CSV or select provider='synthetic' for simulation."
            )
        return run_backtest(
            candles=[p.payload for p in pts],
            instrument_id=req.instrumentId,
            timeframe=req.timeframe,
            data_source=pts[-1].source if pts else prov.name,
            data_type=pts[-1].dataType if pts else prov.data_type,
            strategy=req.strategy,
            initial_capital=req.initialCapital,
            transaction_cost_bps=req.transactionCostBps,
            slippage_bps=req.slippageBps,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
