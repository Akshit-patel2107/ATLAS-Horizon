import json
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.security import get_current_user, get_optional_user
from atlas_infra.database.models import AIConversation, Holding, Portfolio, User
from atlas_infra.database.session import get_db
from atlas_infra.monitoring.audit import record_audit
from atlas_providers.base.registry import provider_registry
from atlas_services.ai.orchestrator import atlas_orchestrator

router = APIRouter(prefix="/api/v1/ai", tags=["atlas-ai"])


class AIQueryReq(BaseModel):
    query: str = Field(min_length=2, max_length=1500)
    language: Optional[str] = None
    provider: Optional[str] = None


@router.post("/query")
async def query_atlas_ai(
    req: AIQueryReq,
    request: Request,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    user_portfolio = None
    if user is not None:
        res = await db.execute(select(Portfolio).where(Portfolio.user_id == user.id))
        pf = res.scalar_one_or_none()
        if pf:
            h_res = await db.execute(select(Holding).where(Holding.portfolio_id == pf.id, Holding.user_id == user.id))
            holdings = h_res.scalars().all()
            prov = provider_registry.get(req.provider)
            live_prices = {}
            for h in holdings:
                try:
                    q = await prov.get_quote(h.instrument_id)
                    live_prices[h.instrument_id] = q.payload.lastPrice
                except Exception:
                    live_prices[h.instrument_id] = h.average_price
            user_portfolio = {
                "cash_inr": pf.cash_inr,
                "holdings": [
                    {
                        "instrumentId": h.instrument_id,
                        "quantity": h.quantity,
                        "averagePrice": h.average_price,
                        "realisedPnl": h.realised_pnl,
                        "sector": h.sector,
                    }
                    for h in holdings
                ],
                "live_prices": live_prices,
            }

    resp = await atlas_orchestrator.answer(
        query=req.query,
        language=req.language,
        provider_name=req.provider,
        user_portfolio=user_portfolio,
        db=db,
    )

    if user is not None:
        db.add(
            AIConversation(
                user_id=user.id,
                query=req.query,
                response_json=json.dumps(resp),
                language=resp["language"],
            )
        )
        await db.commit()
        await record_audit(
            db,
            user_id=user.id,
            action="AI_QUERY",
            resource=resp["domain"],
            ip_address=request.client.host if request.client else "local",
        )
    return resp


@router.get("/history")
async def list_ai_history(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(AIConversation).where(AIConversation.user_id == user.id).order_by(AIConversation.created_at.desc()).limit(25)
    )
    return [
        {
            "id": r.id,
            "query": r.query,
            "language": r.language,
            "response": json.loads(r.response_json),
            "createdAt": r.created_at.isoformat(),
        }
        for r in res.scalars().all()
    ]
