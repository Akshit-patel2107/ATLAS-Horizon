import csv
import io
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.config import get_settings
from atlas_api.core.security import decode_token, enforce_csv_upload_bounds, get_current_user
from atlas_infra.database.models import Holding, JournalEntry, PaperOrder, Portfolio, PriceAlert, User, WatchlistItem
from atlas_infra.database.session import get_db
from atlas_infra.monitoring.audit import record_audit
from atlas_providers.base.registry import provider_registry
from atlas_services.execution.paper_engine import evaluate_paper_order_fill
from atlas_services.instruments.registry import instrument_registry
from atlas_services.portfolio.engine import compute_portfolio_metrics
from atlas_services.risk.engine import compute_position_size

router = APIRouter(prefix="/api/v1", tags=["portfolio-and-paper"])


class HoldingReq(BaseModel):
    instrumentId: str
    quantity: float = Field(gt=0)
    averagePrice: float = Field(gt=0)
    notes: str = ""
    portfolioId: Optional[str] = None


class PortfolioCreateReq(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    cashInr: float = Field(default=1_000_000.0, ge=0)


class JournalReq(BaseModel):
    instrumentId: str = "INE002A01018"
    thesis: str = Field(min_length=2)
    outcome: str = "OPEN"


class PositionSizeReq(BaseModel):
    capitalInr: float = Field(gt=0)
    riskPerTradePct: float = Field(gt=0, le=25)
    entryPrice: float = Field(gt=0)
    stopLossPrice: float = Field(gt=0)


class PaperOrderReq(BaseModel):
    instrumentId: str
    side: Literal["BUY", "SELL"]
    orderType: Literal["MARKET", "LIMIT", "STOP_LOSS"] = "MARKET"
    quantity: int = Field(gt=0)
    limitPrice: float = Field(default=0.0, ge=0)
    stopPrice: float = Field(default=0.0, ge=0)
    strategyTag: str = "Discretionary"


class GuestUser:
    def __init__(self, uid: str):
        self.id = uid


async def _resolve_portfolio_actor(
    authorization: Optional[str] = Header(default=None),
    x_guest_id: Optional[str] = Header(default="guest-local"),
    db: AsyncSession = Depends(get_db),
):
    if authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        payload = decode_token(tok)
        uid = payload.get("sub")
        if uid:
            res = await db.execute(select(User).where(User.id == uid))
            u = res.scalar_one_or_none()
            if u:
                return u
        raise HTTPException(status_code=401, detail="Invalid authentication token")
    return GuestUser(f"guest:{(x_guest_id or 'local')[:32]}")


async def _get_or_create_portfolio(user, db: AsyncSession, portfolio_id: Optional[str] = None) -> Portfolio:
    if portfolio_id:
        res = await db.execute(select(Portfolio).where(Portfolio.id == portfolio_id, Portfolio.user_id == user.id))
        pf = res.scalar_one_or_none()
        if pf is None:
            raise HTTPException(status_code=404, detail="Portfolio not found")
        return pf
    res = await db.execute(select(Portfolio).where(Portfolio.user_id == user.id).order_by(Portfolio.created_at.asc()))
    pf = res.scalars().first()
    if pf is None:
        pf = Portfolio(user_id=user.id, name="Primary Research Portfolio", cash_inr=1_000_000.0)
        db.add(pf)
        await db.commit()
    return pf


@router.get("/portfolios")
async def list_portfolios(user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    await _get_or_create_portfolio(user, db)
    res = await db.execute(select(Portfolio).where(Portfolio.user_id == user.id).order_by(Portfolio.created_at.asc()))
    return [
        {"id": p.id, "name": p.name, "cashInr": p.cash_inr, "createdAt": p.created_at.isoformat()}
        for p in res.scalars().all()
    ]


@router.post("/portfolio/create", status_code=201)
async def create_portfolio(req: PortfolioCreateReq, user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    pf = Portfolio(user_id=user.id, name=req.name.strip(), cash_inr=req.cashInr)
    db.add(pf)
    await db.commit()
    return {"id": pf.id, "name": pf.name, "cashInr": pf.cash_inr, "createdAt": pf.created_at.isoformat()}


@router.get("/portfolio")
async def get_portfolio(portfolio_id: Optional[str] = None, user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    pf = await _get_or_create_portfolio(user, db, portfolio_id=portfolio_id)
    res = await db.execute(select(Holding).where(Holding.portfolio_id == pf.id, Holding.user_id == user.id))
    rows = res.scalars().all()
    prov = provider_registry.get("bhavcopy")
    live_prices: dict[str, float] = {}
    for r in rows:
        try:
            q = await prov.get_quote(r.instrument_id)
            live_prices[r.instrument_id] = q.payload.lastPrice
        except Exception:
            live_prices[r.instrument_id] = r.average_price

    bench_ret = 0.0
    try:
        nifty_pts = await prov.get_historical_data("NIFTY 50", "1d")
        if len(nifty_pts) >= 2:
            bench_ret = round(((nifty_pts[-1].payload.close / nifty_pts[0].payload.close) - 1.0) * 100.0, 2)
    except Exception:
        pass

    holdings_data = [
        {
            "id": r.id,
            "instrumentId": r.instrument_id,
            "quantity": r.quantity,
            "averagePrice": r.average_price,
            "realisedPnl": r.realised_pnl,
            "sector": r.sector,
            "notes": r.notes,
            "createdAt": r.created_at.isoformat(),
        }
        for r in rows
    ]
    summary = compute_portfolio_metrics(
        cash_inr=pf.cash_inr,
        holdings=holdings_data,
        live_prices=live_prices,
        benchmark_return_pct=bench_ret,
    )
    summary["portfolioId"] = pf.id
    summary["portfolioName"] = pf.name
    summary["userId"] = user.id
    summary["dataType"] = "HISTORICAL"
    return summary


@router.post("/portfolio/holdings", status_code=201)
async def add_holding(req: HoldingReq, request: Request, user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    rec = instrument_registry.get(req.instrumentId)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {req.instrumentId}")
    pf = await _get_or_create_portfolio(user, db, portfolio_id=req.portfolioId)
    h = Holding(
        portfolio_id=pf.id,
        user_id=user.id,
        instrument_id=rec["isin"],
        quantity=req.quantity,
        average_price=req.averagePrice,
        sector=rec.get("sector") or "Unclassified",
        notes=req.notes,
    )
    db.add(h)
    await db.commit()
    await record_audit(db, user_id=user.id, action="HOLDING_ADDED", resource=rec["isin"], ip_address=request.client.host if request.client else "local")
    return {"id": h.id, "instrumentId": h.instrument_id, "quantity": h.quantity, "averagePrice": h.average_price}


@router.delete("/portfolio/holdings/{holding_id}")
async def delete_holding(holding_id: str, user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Holding).where(Holding.id == holding_id, Holding.user_id == user.id))
    h = res.scalar_one_or_none()
    if not h:
        raise HTTPException(status_code=404, detail="Holding not found")
    await db.delete(h)
    await db.commit()
    return {"deleted": True}


@router.post("/portfolio/import-csv", status_code=201)
async def import_portfolio_csv(
    file: UploadFile = File(...),
    portfolio_id: Optional[str] = None,
    symbol_col: Optional[str] = None,
    qty_col: Optional[str] = None,
    price_col: Optional[str] = None,
    user = Depends(_resolve_portfolio_actor),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    text = enforce_csv_upload_bounds(raw)
    pf = await _get_or_create_portfolio(user, db, portfolio_id=portfolio_id)
    reader = csv.DictReader(io.StringIO(text))
    added = 0
    for row in reader:
        sym = (
            (row.get(symbol_col) if symbol_col else None)
            or row.get("instrumentId")
            or row.get("isin")
            or row.get("ISIN")
            or row.get("symbol")
            or row.get("Symbol")
            or row.get("TradingSymbol")
            or ""
        ).strip()
        rec = instrument_registry.get(sym)
        if not rec:
            continue
        qty_raw = (row.get(qty_col) if qty_col else None) or row.get("quantity") or row.get("Qty") or row.get("qty") or "0"
        avg_raw = (row.get(price_col) if price_col else None) or row.get("averagePrice") or row.get("AvgPrice") or row.get("avg_price") or "0"
        qty = float(qty_raw)
        avg = float(avg_raw)
        if qty <= 0 or avg <= 0:
            continue
        db.add(
            Holding(
                portfolio_id=pf.id,
                user_id=user.id,
                instrument_id=rec["isin"],
                quantity=qty,
                average_price=avg,
                sector=rec.get("sector") or "Unclassified",
            )
        )
        added += 1
    await db.commit()
    return {"importedCount": added, "portfolioId": pf.id}


@router.get("/portfolio/journal")
async def list_journal(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(JournalEntry).where(JournalEntry.user_id == user.id))
    return [
        {"id": r.id, "instrumentId": r.instrument_id, "thesis": r.thesis, "outcome": r.outcome, "createdAt": r.created_at.isoformat()}
        for r in res.scalars().all()
    ]


@router.post("/portfolio/journal", status_code=201)
async def add_journal(req: JournalReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    j = JournalEntry(user_id=user.id, instrument_id=req.instrumentId, thesis=req.thesis, outcome=req.outcome)
    db.add(j)
    await db.commit()
    return {"id": j.id, "instrumentId": j.instrument_id, "thesis": j.thesis}


@router.post("/risk/position-size")
async def position_size(req: PositionSizeReq):
    try:
        return compute_position_size(
            capital_inr=req.capitalInr,
            risk_per_trade_pct=req.riskPerTradePct,
            entry_price=req.entryPrice,
            stop_loss_price=req.stopLossPrice,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/paper/orders", status_code=201)
async def place_paper_order(req: PaperOrderReq, request: Request, user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    if get_settings().public_mode:
        raise HTTPException(status_code=403, detail="Paper trading / virtual simulation using exchange prices is disabled in PUBLIC mode.")
    rec = instrument_registry.get(req.instrumentId)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {req.instrumentId}")
    prov = provider_registry.get("bhavcopy")
    q = await prov.get_quote(rec["isin"])
    status_str, fill_px, note = evaluate_paper_order_fill(
        side=req.side,
        order_type=req.orderType,
        market_price=q.payload.lastPrice,
        limit_price=req.limitPrice,
        stop_price=req.stopPrice,
    )
    order = PaperOrder(
        user_id=user.id,
        instrument_id=rec["isin"],
        side=req.side,
        order_type=req.orderType,
        quantity=req.quantity,
        limit_price=req.limitPrice,
        stop_price=req.stopPrice,
        fill_price=fill_px,
        status=status_str,
        strategy_tag=req.strategyTag,
        data_type="SIMULATED",
    )
    db.add(order)
    await db.commit()
    await record_audit(db, user_id=user.id, action="PAPER_ORDER", resource=rec["isin"], detail=f"{req.side} {req.quantity} ({status_str})", ip_address=request.client.host if request.client else "local")
    return {
        "id": order.id,
        "instrumentId": order.instrument_id,
        "side": order.side,
        "orderType": order.order_type,
        "quantity": order.quantity,
        "fillPrice": order.fill_price,
        "status": order.status,
        "dataType": "SIMULATED",
        "note": f"{note} (Paper trading only — not an exchange execution)",
        "createdAt": order.created_at.isoformat(),
    }


@router.get("/paper/orders")
async def list_paper_orders(user = Depends(_resolve_portfolio_actor), db: AsyncSession = Depends(get_db)):
    if get_settings().public_mode:
        raise HTTPException(status_code=403, detail="Paper trading is disabled in PUBLIC mode.")
    res = await db.execute(select(PaperOrder).where(PaperOrder.user_id == user.id).order_by(PaperOrder.created_at.desc()))
    return [
        {
            "id": o.id,
            "instrumentId": o.instrument_id,
            "side": o.side,
            "orderType": o.order_type,
            "quantity": o.quantity,
            "limitPrice": o.limit_price,
            "stopPrice": o.stop_price,
            "fillPrice": o.fill_price,
            "status": o.status,
            "strategyTag": o.strategy_tag,
            "dataType": o.data_type,
            "createdAt": o.created_at.isoformat(),
        }
        for o in res.scalars().all()
    ]


@router.post("/paper/orders/{order_id}/cancel")
async def cancel_paper_order(order_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(PaperOrder).where(PaperOrder.id == order_id, PaperOrder.user_id == user.id))
    o = res.scalar_one_or_none()
    if not o:
        raise HTTPException(status_code=404, detail="Paper order not found")
    if o.status == "FILLED":
        raise HTTPException(status_code=400, detail="Cannot cancel already filled simulated order")
    o.status = "CANCELLED"
    await db.commit()
    return {"id": o.id, "status": o.status}


class WatchlistReq(BaseModel):
    instrumentId: str
    note: str = ""


class AlertReq(BaseModel):
    instrumentId: str
    condition: Literal["ABOVE", "BELOW"] = "ABOVE"
    targetPrice: float = Field(gt=0)


@router.get("/watchlist")
async def list_watchlist(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(WatchlistItem).where(WatchlistItem.user_id == user.id).order_by(WatchlistItem.created_at.desc()))
    items = res.scalars().all()
    prov = provider_registry.get("bhavcopy")
    out = []
    for item in items:
        quote_info = None
        try:
            q = await prov.get_quote(item.instrument_id)
            quote_info = {"lastPrice": q.payload.lastPrice, "changePercent": q.payload.changePercent, "dataType": q.dataType}
        except Exception:
            pass
        out.append({"id": item.id, "instrumentId": item.instrument_id, "note": item.note, "quote": quote_info})
    return out


@router.post("/watchlist", status_code=201)
async def add_watchlist_item(req: WatchlistReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rec = instrument_registry.get(req.instrumentId)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {req.instrumentId}")
    isin = rec["isin"]
    existing = await db.execute(select(WatchlistItem).where(WatchlistItem.user_id == user.id, WatchlistItem.instrument_id == isin))
    row = existing.scalar_one_or_none()
    if row is None:
        row = WatchlistItem(user_id=user.id, instrument_id=isin, note=req.note)
        db.add(row)
        await db.commit()
    return {"id": row.id, "instrumentId": row.instrument_id, "note": row.note}


@router.delete("/watchlist/{item_id}")
async def delete_watchlist_item(item_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(WatchlistItem).where(WatchlistItem.id == item_id, WatchlistItem.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Watchlist item not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}


@router.get("/alerts")
async def list_alerts(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(PriceAlert).where(PriceAlert.user_id == user.id).order_by(PriceAlert.created_at.desc()))
    alerts = res.scalars().all()
    prov = provider_registry.get("bhavcopy")
    out = []
    for a in alerts:
        triggered = False
        ref_price = None
        data_type = "HISTORICAL"
        try:
            q = await prov.get_quote(a.instrument_id)
            ref_price = q.payload.lastPrice
            data_type = q.dataType
            if a.active:
                triggered = (a.condition == "ABOVE" and ref_price >= a.target_price) or (a.condition == "BELOW" and ref_price <= a.target_price)
        except Exception:
            pass
        out.append({
            "id": a.id,
            "instrumentId": a.instrument_id,
            "condition": a.condition,
            "targetPrice": a.target_price,
            "active": a.active,
            "triggered": triggered,
            "referencePrice": ref_price,
            "dataType": data_type,
        })
    return out


@router.post("/alerts", status_code=201)
async def create_alert(req: AlertReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rec = instrument_registry.get(req.instrumentId)
    if not rec:
        raise HTTPException(status_code=404, detail=f"Unknown instrument: {req.instrumentId}")
    isin = rec["isin"]
    a = PriceAlert(user_id=user.id, instrument_id=isin, condition=req.condition, target_price=req.targetPrice)
    db.add(a)
    await db.commit()
    return {"id": a.id, "instrumentId": a.instrument_id, "condition": a.condition, "targetPrice": a.target_price, "active": a.active}


@router.delete("/alerts/{alert_id}")
async def delete_alert(alert_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(PriceAlert).where(PriceAlert.id == alert_id, PriceAlert.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Alert not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}
