import json
from datetime import datetime, timezone
from typing import Any, Literal, Optional
import numpy as np

from fastapi import APIRouter, Depends, HTTPException, Header, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.config import get_settings
from atlas_api.core.security import decode_token
from atlas_infra.database.models import ForecastRecord, JournalEntry, ThesisRecord, User
from atlas_infra.database.session import get_db
from atlas_providers.broker.adapters import groww_adapter
from atlas_services.analytics.filing_diff import diff_filings
from atlas_services.analytics.forecasting import run_walk_forward_forecast
from atlas_services.analytics.thesis import evaluate_thesis_conditions
from atlas_services.instruments.registry import instrument_registry
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline
from atlas_services.portfolio.engine import compute_before_entry_risk, compute_trading_mirror

router = APIRouter(prefix="/api/v1", tags=["standout-and-forecasting"])


async def _resolve_user_or_guest(
    authorization: Optional[str] = Header(default=None),
    x_guest_id: Optional[str] = Header(default="guest-local"),
    db: AsyncSession = Depends(get_db),
) -> str:
    """
    Allows local guest workspace isolation (X-Guest-Id) when user has not signed in
    so Portfolio, Journal, Trading Mirror, and Theses work out of the box on laptop
    while maintaining strict multi-user DB separation when authenticated.
    """
    if authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        try:
            payload = decode_token(tok)
            uid = payload.get("sub")
            if uid:
                res = await db.execute(select(User).where(User.id == uid))
                u = res.scalar_one_or_none()
                if u:
                    return u.id
        except Exception:
            pass
    return f"guest:{(x_guest_id or 'local')[:32]}"


def _require_personal_mode() -> None:
    if get_settings().public_mode:
        raise HTTPException(
            status_code=403,
            detail="Exchange prices, forecasts, and similar-day studies are disabled in PUBLIC mode until exchange/SEBI permissions are recorded.",
        )


# ─── 1. THESIS TRACKER (Flagship) ─────────────────────────────────────────────
class ThesisReq(BaseModel):
    instrumentId: str
    title: str = Field(min_length=2, max_length=160)
    rationale: str = Field(min_length=3)
    conditions: list[dict[str, Any]] = []
    latestMetrics: dict[str, float] = {}


@router.get("/theses")
async def list_theses(owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ThesisRecord).where(ThesisRecord.user_id == owner).order_by(ThesisRecord.created_at.desc()))
    out = []
    for r in res.scalars().all():
        conds = json.loads(r.conditions_json)
        eval_res = evaluate_thesis_conditions(instrument_id=r.instrument_id, conditions=conds)
        out.append({
            "id": r.id,
            "instrumentId": r.instrument_id,
            "title": r.title,
            "rationale": r.rationale,
            "conditions": conds,
            "status": eval_res["status"],
            "evidence": eval_res["evidence"],
            "publicMode": eval_res["publicMode"],
            "createdAt": r.created_at.isoformat(),
        })
    return out


@router.post("/theses", status_code=201)
async def create_thesis(req: ThesisReq, owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    rec = instrument_registry.get(req.instrumentId)
    iid = rec["isin"] if rec else req.instrumentId.upper()
    eval_res = evaluate_thesis_conditions(instrument_id=iid, conditions=req.conditions, latest_metrics=req.latestMetrics)
    row = ThesisRecord(
        user_id=owner,
        instrument_id=iid,
        title=req.title,
        rationale=req.rationale,
        conditions_json=json.dumps(req.conditions),
        status=eval_res["status"],
        evidence_json=json.dumps(eval_res["evidence"]),
    )
    db.add(row)
    await db.commit()
    return {
        "id": row.id,
        "instrumentId": row.instrument_id,
        "title": row.title,
        "rationale": row.rationale,
        "conditions": req.conditions,
        "status": eval_res["status"],
        "evidence": eval_res["evidence"],
        "createdAt": row.created_at.isoformat(),
    }


@router.delete("/theses/{thesis_id}")
async def delete_thesis(thesis_id: str, owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ThesisRecord).where(ThesisRecord.id == thesis_id, ThesisRecord.user_id == owner))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Thesis record not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}


# ─── 2. FILING CHANGES COMPARATOR ──────────────────────────────────────────────
class FilingDiffReq(BaseModel):
    previousText: str = Field(min_length=2)
    currentText: str = Field(min_length=2)
    previousLabel: str = "Q2 FY26"
    currentLabel: str = "Q3 FY26"


@router.post("/filings/diff")
async def compare_filings(req: FilingDiffReq):
    return diff_filings(req.previousText, req.currentText, req.previousLabel, req.currentLabel)


# ─── 3. ATLAS READ EMPIRICAL SIMILARITY (atlas-terminal.html spec) ─────────────
@router.get("/atlas-read/{instrument_id:path}")
async def get_atlas_read(instrument_id: str):
    """
    Computes empirical statistics matching atlas-terminal.html:
    SMA(50), RSI(14), ATR%(14), Volume vs 20D avg, 20D High/Low, and
    'What followed similar days' (same side of SMA50 & same RSI band <40 / 40-60 / >60).
    Blocked in PUBLIC mode (HTTP 403).
    """
    _require_personal_mode()
    rec = instrument_registry.get(instrument_id)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {instrument_id}")
    isin = rec["isin"]
    con = bhavcopy_pipeline._connect()
    try:
        rows = con.execute(
            """
            SELECT trade_date, open, high, low, close, volume
            FROM daily_bars
            WHERE isin = ? AND exchange = 'NSE'
            ORDER BY trade_date ASC
            """,
            [isin],
        ).fetchall()
    finally:
        con.close()

    if len(rows) < 60:
        return {
            "instrumentId": isin,
            "symbol": rec.get("nseSymbol") or rec["symbol"],
            "ready": False,
            "barsCount": len(rows),
            "message": f"At least 60 daily bars needed for empirical similarity read; found {len(rows)}. Load a CSV or sync Bhavcopy history.",
        }

    dates = [r[0] for r in rows]
    highs = np.array([r[2] for r in rows], dtype=float)
    lows = np.array([r[3] for r in rows], dtype=float)
    closes = np.array([r[4] for r in rows], dtype=float)
    vols = np.array([r[5] for r in rows], dtype=float)
    n = len(closes)

    # SMA 50
    sma50 = np.full(n, np.nan)
    for i in range(49, n):
        sma50[i] = float(np.mean(closes[i - 49 : i + 1]))

    # Wilder RSI 14
    rsi14 = np.full(n, np.nan)
    diffs = np.diff(closes)
    gains = np.where(diffs > 0, diffs, 0.0)
    losses = np.where(diffs < 0, -diffs, 0.0)
    ag, al = float(np.mean(gains[:14])), float(np.mean(losses[:14]))
    for i in range(14, n):
        if i > 14:
            ag = (ag * 13 + gains[i - 1]) / 14.0
            al = (al * 13 + losses[i - 1]) / 14.0
        rsi14[i] = 100.0 if al == 0 else (100.0 - 100.0 / (1.0 + ag / al))

    def _band(val: float) -> int:
        return 0 if val < 40.0 else (2 if val > 60.0 else 1)

    cur_up = bool(closes[-1] > sma50[-1])
    cur_band = _band(float(rsi14[-1]))

    same: list[float] = []
    all_5d: list[float] = []
    for i in range(49, n - 5):
        if np.isnan(sma50[i]) or np.isnan(rsi14[i]):
            continue
        fwd = float(((closes[i + 5] / closes[i]) - 1.0) * 100.0)
        all_5d.append(fwd)
        if bool(closes[i] > sma50[i]) == cur_up and _band(float(rsi14[i])) == cur_band:
            same.append(fwd)

    # 14D ATR % & 20D range
    trs = [max(highs[-14 + j] - lows[-14 + j], abs(highs[-14 + j] - closes[-15 + j]), abs(lows[-14 + j] - closes[-15 + j])) for j in range(14)]
    atr_pct = round((float(np.mean(trs)) / closes[-1]) * 100.0, 2)
    avg_vol20 = float(np.mean(vols[-21:-1]))
    vol_ratio = round(float(vols[-1] / avg_vol20), 2) if avg_vol20 > 0 else None

    same_sorted = sorted(same)
    similar_stats = None
    if len(same_sorted) >= 8:
        similar_stats = {
            "similarDaysFound": len(same_sorted),
            "higher5DaysLaterPct": round(sum(1 for x in same_sorted if x > 0) / len(same_sorted) * 100.0, 1),
            "allDaysHigherPct": round(sum(1 for x in all_5d if x > 0) / max(len(all_5d), 1) * 100.0, 1),
            "medianOutcomePct": round(float(np.median(same_sorted)), 2),
            "p10OutcomePct": round(float(np.quantile(same_sorted, 0.1)), 2),
            "p90OutcomePct": round(float(np.quantile(same_sorted, 0.9)), 2),
            "caveat": "Similar = same side of SMA 50 and RSI(14) band (<40, 40-60, >60). Overlapping 5-day windows; historical frequency only, never a forecast or advice.",
        }

    return {
        "instrumentId": isin,
        "symbol": rec.get("nseSymbol") or rec["symbol"],
        "asOfDate": dates[-1],
        "barsCount": n,
        "ready": True,
        "dataType": "EOD",
        "source": f"NSE UDiFF EOD ({dates[-1]})",
        "trend": "Above SMA 50" if cur_up else "At or below SMA 50",
        "rsi14": round(float(rsi14[-1]), 2),
        "avgRange14Pct": atr_pct,
        "volumeVs20dAvg": vol_ratio,
        "high20d": round(float(np.max(highs[-21:-1])), 2),
        "low20d": round(float(np.min(lows[-21:-1])), 2),
        "whatFollowedSimilarDays": similar_stats,
        "insufficientSimilarReason": None if similar_stats else f"Only {len(same_sorted)} similar historical days in current archive (need >= 8).",
    }


# ─── 4. TRADING MIRROR, JOURNAL v2 & RISK BEFORE ENTRY ─────────────────────────
class JournalTradeReq(BaseModel):
    instrumentId: str
    side: Literal["LONG", "SHORT"] = "LONG"
    entryDate: str
    exitDate: str = ""
    entryPrice: float = Field(gt=0)
    exitPrice: float = Field(default=0.0, ge=0)
    quantity: float = Field(gt=0)
    setupTag: str = "Breakout"
    mistakeTags: list[str] = []
    screenshotDataUrl: str = ""
    notes: str = ""


@router.get("/journal/trades")
async def list_journal_trades(owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(JournalEntry).where(JournalEntry.user_id == owner).order_by(JournalEntry.created_at.desc()))
    rows = res.scalars().all()
    trades = []
    for r in rows:
        trades.append({
            "id": r.id,
            "instrumentId": r.instrument_id,
            "side": r.side or "LONG",
            "entryDate": r.entry_date,
            "exitDate": r.exit_date,
            "entryPrice": r.entry_price,
            "exitPrice": r.exit_price,
            "quantity": r.quantity,
            "pnlInr": r.pnl_inr,
            "holdingDays": r.holding_days,
            "weekday": r.weekday,
            "setupTag": r.setup_tag,
            "mistakeTags": json.loads(r.mistake_tags_json or "[]"),
            "screenshotDataUrl": r.screenshot_data_url or "",
            "notes": r.thesis,
            "outcome": r.outcome,
        })
    mirror = compute_trading_mirror(trades)
    return {"trades": trades, "mirrorSummary": mirror}


@router.post("/journal/trades", status_code=201)
async def add_journal_trade(req: JournalTradeReq, owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    if len(req.screenshotDataUrl) > 350_000:
        raise HTTPException(status_code=400, detail="Screenshot exceeds 350 KB limit")
    pnl = 0.0
    if req.exitPrice > 0:
        diff = (req.exitPrice - req.entryPrice) if req.side == "LONG" else (req.entryPrice - req.exitPrice)
        pnl = round(diff * req.quantity, 2)
    h_days = 0
    weekday = ""
    try:
        ed = datetime.strptime(req.entryDate[:10], "%Y-%m-%d").date()
        weekday = ed.strftime("%a")
        if req.exitDate:
            xd = datetime.strptime(req.exitDate[:10], "%Y-%m-%d").date()
            h_days = max(0, (xd - ed).days)
    except ValueError:
        pass
    outcome = "OPEN" if req.exitPrice <= 0 else ("WIN" if pnl > 0 else "LOSS")
    row = JournalEntry(
        user_id=owner,
        instrument_id=req.instrumentId.upper(),
        side=req.side,
        entry_date=req.entryDate,
        exit_date=req.exitDate,
        entry_price=req.entryPrice,
        exit_price=req.exitPrice,
        quantity=req.quantity,
        pnl_inr=pnl,
        holding_days=h_days,
        weekday=weekday,
        setup_tag=req.setupTag,
        mistake_tags_json=json.dumps(req.mistakeTags),
        screenshot_data_url=req.screenshotDataUrl,
        thesis=req.notes or f"{req.setupTag} setup",
        outcome=outcome,
    )
    db.add(row)
    await db.commit()
    return {"id": row.id, "pnlInr": pnl, "outcome": outcome, "holdingDays": h_days, "weekday": weekday}


@router.delete("/journal/trades/{trade_id}")
async def delete_journal_trade(trade_id: str, owner: str = Depends(_resolve_user_or_guest), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(JournalEntry).where(JournalEntry.id == trade_id, JournalEntry.user_id == owner))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Journal trade not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}


class RiskBeforeEntryReq(BaseModel):
    capitalInr: float = Field(gt=0)
    riskPct: float = Field(gt=0, le=20)
    entryPrice: float = Field(gt=0)
    stopLossPrice: float = Field(gt=0)
    targetPrice: Optional[float] = None
    segment: Literal["EQUITY_DELIVERY", "EQUITY_INTRADAY"] = "EQUITY_DELIVERY"


@router.post("/risk/before-entry")
async def risk_before_entry(req: RiskBeforeEntryReq):
    try:
        return compute_before_entry_risk(
            capital_inr=req.capitalInr,
            risk_pct=req.riskPct,
            entry_price=req.entryPrice,
            stop_loss_price=req.stopLossPrice,
            target_price=req.targetPrice,
            segment=req.segment,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ─── 5. WALK-FORWARD STATISTICAL FORECASTING ENGINE ────────────────────────────
class ForecastReq(BaseModel):
    instrumentId: str = "RELIANCE"
    horizonDays: Literal[1, 5, 20] = 5


@router.post("/forecast/run")
async def run_forecast(req: ForecastReq, db: AsyncSession = Depends(get_db)):
    _require_personal_mode()
    rec = instrument_registry.get(req.instrumentId)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {req.instrumentId}")
    isin = rec["isin"]
    con = bhavcopy_pipeline._connect()
    try:
        rows = con.execute(
            """
            SELECT trade_date, close, volume
            FROM daily_bars
            WHERE isin = ? AND exchange = 'NSE'
            ORDER BY trade_date ASC
            """,
            [isin],
        ).fetchall()
    finally:
        con.close()

    dates = [r[0] for r in rows]
    closes = [float(r[1]) for r in rows]
    vols = [float(r[2]) for r in rows]
    res = run_walk_forward_forecast(
        instrument_id=isin,
        closes=closes,
        volumes=vols,
        dates=dates,
        horizon_days=req.horizonDays,
    )
    if res.get("samples", 0) > 0:
        row = ForecastRecord(
            instrument_id=isin,
            horizon_days=req.horizonDays,
            as_of_date=res["asOfDate"],
            model_name=res["bestModel"],
            base_rate_up_pct=res["metrics"]["baseRateUpPct"],
            model_prob_up=round((res.get("latestProbabilityUpPct") or res["metrics"]["baseRateUpPct"]) / 100.0, 4),
            range_low_pct=res["historical80PctRangePct"][0] if res.get("historical80PctRangePct") else 0.0,
            range_high_pct=res["historical80PctRangePct"][1] if res.get("historical80PctRangePct") else 0.0,
            edge_passed=res["edgePassed"],
        )
        db.add(row)
        await db.commit()
    return res


@router.get("/forecast/history")
async def list_forecast_history(limit: int = Query(default=30, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    _require_personal_mode()
    res = await db.execute(select(ForecastRecord).order_by(ForecastRecord.created_at.desc()).limit(limit))
    return [
        {
            "id": r.id,
            "instrumentId": r.instrument_id,
            "horizonDays": r.horizon_days,
            "asOfDate": r.as_of_date,
            "modelName": r.model_name,
            "baseRateUpPct": r.base_rate_up_pct,
            "modelProbUpPct": round(r.model_prob_up * 100.0, 2),
            "edgePassed": r.edge_passed,
            "actualReturnPct": r.actual_return_pct,
            "createdAt": r.created_at.isoformat(),
        }
        for r in res.scalars().all()
    ]


# ─── 6. GROWW PRIVATE HEALTH CHECK & PERSONAL QUOTE ────────────────────────────
@router.get("/broker/groww/health")
async def groww_health():
    return await groww_adapter.health_check()
