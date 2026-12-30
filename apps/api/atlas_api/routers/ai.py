import json
from typing import Optional

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.security import decode_token, get_current_user, get_optional_user
from atlas_infra.database.models import AIConversation, Holding, Portfolio, User
from atlas_infra.database.session import get_db
from atlas_infra.monitoring.audit import record_audit
from atlas_providers.base.registry import provider_registry
from atlas_services.ai.gemini_gateway import gemini_gateway
from atlas_services.ai.orchestrator import atlas_orchestrator

router = APIRouter(prefix="/api/v1/ai", tags=["atlas-ai"])


@router.get("/status")
async def ai_gateway_status():
    from atlas_api.core.config import get_settings
    s = get_settings()
    return {
        "gemini": gemini_gateway.config_status(),
        "ollama": {
            "provider": s.ai_provider,
            "baseUrl": s.ollama_base_url,
            "recommendedModels": [
                {"id": "qwen2.5:3b", "sizeGb": 1.9, "licence": "Apache-2.0", "note": "Recommended for 15.6 GB ARM64 laptop CPU"},
                {"id": "qwen2.5:7b", "sizeGb": 4.7, "licence": "Apache-2.0", "note": "Higher accuracy if >=6 GB free RAM"},
            ],
        },
        "publicMode": s.public_mode,
    }


class AIQueryReq(BaseModel):
    query: str = Field(min_length=2, max_length=1500)
    language: Optional[str] = None
    provider: Optional[str] = None
    instrumentId: Optional[str] = None


@router.post("/query")
async def query_atlas_ai(
    req: AIQueryReq,
    request: Request,
    x_guest_id: Optional[str] = Header(default="guest-local"),
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    actor_id = user.id if user is not None else f"guest:{(x_guest_id or 'local')[:32]}"
    user_portfolio = None
    res = await db.execute(select(Portfolio).where(Portfolio.user_id == actor_id).order_by(Portfolio.created_at.asc()))
    pf = res.scalars().first()
    if pf:
        h_res = await db.execute(select(Holding).where(Holding.portfolio_id == pf.id, Holding.user_id == actor_id))
        holdings = h_res.scalars().all()
        if holdings:
            try:
                prov = provider_registry.get(req.provider)
            except PermissionError:
                prov = None
            live_prices = {}
            for h in holdings:
                if prov is None:
                    live_prices[h.instrument_id] = h.average_price
                    continue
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
        context_instrument_id=req.instrumentId,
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
