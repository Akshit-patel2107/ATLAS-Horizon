import json
from typing import Any, Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_api.core.security import get_current_user
from atlas_infra.database.models import ChartDrawing, ResearchTrail, User
from atlas_infra.database.session import get_db

router = APIRouter(prefix="/api/v1", tags=["trails-and-drawings"])


class TrailReq(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    steps: list[dict[str, Any]]
    notes: str = ""


class DrawingReq(BaseModel):
    instrumentId: str
    drawingType: Literal["horizontal", "trendline", "fibonacci"]
    payload: dict[str, Any]


@router.get("/trails")
async def list_trails(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ResearchTrail).where(ResearchTrail.user_id == user.id).order_by(ResearchTrail.created_at.desc()))
    return [
        {
            "id": r.id,
            "title": r.title,
            "steps": json.loads(r.steps_json),
            "notes": r.notes,
            "createdAt": r.created_at.isoformat(),
        }
        for r in res.scalars().all()
    ]


@router.post("/trails", status_code=201)
async def save_trail(req: TrailReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = ResearchTrail(user_id=user.id, title=req.title, steps_json=json.dumps(req.steps), notes=req.notes)
    db.add(row)
    await db.commit()
    return {"id": row.id, "title": row.title, "steps": req.steps, "notes": row.notes, "createdAt": row.created_at.isoformat()}


@router.delete("/trails/{trail_id}")
async def delete_trail(trail_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ResearchTrail).where(ResearchTrail.id == trail_id, ResearchTrail.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Trail not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}


@router.get("/drawings/{instrument_id:path}")
async def list_drawings(instrument_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(ChartDrawing).where(ChartDrawing.user_id == user.id, ChartDrawing.instrument_id == instrument_id).order_by(ChartDrawing.created_at.asc())
    )
    return [
        {"id": r.id, "instrumentId": r.instrument_id, "drawingType": r.drawing_type, "payload": json.loads(r.payload_json)}
        for r in res.scalars().all()
    ]


@router.post("/drawings", status_code=201)
async def save_drawing(req: DrawingReq, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    row = ChartDrawing(
        user_id=user.id,
        instrument_id=req.instrumentId,
        drawing_type=req.drawingType,
        payload_json=json.dumps(req.payload),
    )
    db.add(row)
    await db.commit()
    return {"id": row.id, "instrumentId": row.instrument_id, "drawingType": row.drawing_type, "payload": req.payload}


@router.delete("/drawings/{drawing_id}")
async def delete_drawing(drawing_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ChartDrawing).where(ChartDrawing.id == drawing_id, ChartDrawing.user_id == user.id))
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Drawing not found")
    await db.delete(row)
    await db.commit()
    return {"deleted": True}
