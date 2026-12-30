from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from atlas_api.core.config import get_settings
from atlas_api.core.security import rate_limiter
from atlas_api.routers import ai, analytics, auth, features, market, portfolio, trails, ws
from atlas_infra.database.session import init_db
from atlas_providers.base.registry import provider_registry
from atlas_services.ai.rag import rag_engine
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


@asynccontextmanager
async def lifespan(_app: FastAPI):
    from atlas_infra.database.session import get_session_factory
    from atlas_infra.database.vector_store import upsert_knowledge_embeddings

    await init_db()
    con = bhavcopy_pipeline._connect()
    try:
        bhavcopy_pipeline.ensure_schema(con)
        cnt = con.execute("SELECT COUNT(*) FROM security_master").fetchone()[0]
    finally:
        con.close()
    if cnt == 0:
        bhavcopy_pipeline.ingest_all()
    rag_engine.load()
    chunks = [
        {"doc_id": c.doc_id, "title": c.title, "layer": c.layer, "source": c.source, "text": c.text}
        for c in rag_engine._chunks
    ]
    if chunks:
        async with get_session_factory()() as session:
            await upsert_knowledge_embeddings(session, chunks)
    yield


app = FastAPI(
    title="ATLAS Horizon API",
    version="1.0.0",
    description="Financial Intelligence Environment API with typed MarketDataPoint contracts",
    lifespan=lifespan,
)

@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if request.method == "OPTIONS":
        return await call_next(request)
    settings = get_settings()
    rate_limiter.max_requests = settings.rate_limit_requests
    rate_limiter.window_seconds = settings.rate_limit_window_seconds
    client_ip = request.client.host if request.client else "local"
    allowed, retry_after = rate_limiter.check(client_ip)
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded"},
            headers={"Retry-After": str(retry_after)},
        )
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health")
async def health():
    settings = get_settings()
    try:
        prov = provider_registry.get(settings.primary_provider)
        prov_health = (await prov.health_check()).model_dump()
    except PermissionError as exc:
        prov_health = {"name": settings.primary_provider, "status": "PUBLIC_LOCKED", "dataType": "UNAVAILABLE", "freshness": "UNKNOWN", "detail": str(exc)}
    return {
        "status": "OK",
        "environment": settings.env,
        "publicMode": settings.public_mode,
        "primaryProvider": prov_health,
        "availableProviders": provider_registry.list_names(),
        "simulateStale": settings.simulate_stale_provider,
    }


app.include_router(auth.router)
app.include_router(market.router)
app.include_router(analytics.router)
app.include_router(portfolio.router)
app.include_router(trails.router)
app.include_router(ai.router)
app.include_router(ws.router)
app.include_router(features.router)
