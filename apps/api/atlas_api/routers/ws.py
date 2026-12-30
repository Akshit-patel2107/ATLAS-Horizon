import asyncio
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from atlas_providers.base.registry import provider_registry

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/stream")
async def market_stream(websocket: WebSocket, instrument: str = "NSE:IDX:NIFTY50", provider: str = "csv"):
    """
    Permitted WebSocket stream with heartbeats and explicit dataType/freshness.
    Never fabricates random live ticks.
    """
    await websocket.accept()
    try:
        prov = provider_registry.get(provider)
        instruments = [s.strip() for s in instrument.split(",") if s.strip()][:25]
        async for quote in prov.subscribe_quotes(instruments):
            await websocket.send_json({"type": "quote", "data": quote.model_dump()})

        while True:
            await asyncio.sleep(15)
            await websocket.send_json(
                {
                    "type": "heartbeat",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "provider": prov.name,
                    "dataType": prov.data_type,
                }
            )
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "detail": str(exc)})
            await websocket.close()
        except Exception:
            pass
