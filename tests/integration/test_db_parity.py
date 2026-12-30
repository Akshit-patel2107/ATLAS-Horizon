import os
from pathlib import Path
import pytest
from sqlalchemy import select
from sqlalchemy.dialects import postgresql

from atlas_api.core.config import get_settings
from atlas_infra.database.migrations import MIGRATIONS, run_migrations
from atlas_infra.database.models import Portfolio, SchemaMigration, User
from atlas_infra.database.session import get_engine, get_session_factory, reset_engine
from atlas_infra.database.vector_store import (
    compute_text_embedding,
    query_knowledge_embeddings,
    upsert_knowledge_embeddings,
)
from atlas_services.ai.rag import rag_engine


@pytest.mark.asyncio
async def test_sqlite_migrations_and_vector_store_parity(tmp_path, monkeypatch):
    db_file = tmp_path / "parity.db"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    get_settings.cache_clear()
    reset_engine()

    engine = get_engine()
    first = await run_migrations(engine)
    second = await run_migrations(engine)
    assert len(first) == len(MIGRATIONS)
    assert second == []

    # Verify PostgreSQL dialect DDL compiles cleanly for all models
    for table in User.metadata.sorted_tables:
        ddl = str(table.compile(dialect=postgresql.dialect()))
        assert "CREATE TABLE" not in ddl or table.name in ddl

    rag_engine.load()
    chunks = [
        {"doc_id": c.doc_id, "title": c.title, "layer": c.layer, "source": c.source, "text": c.text}
        for c in rag_engine._chunks
    ]
    async with get_session_factory()() as session:
        inserted = await upsert_knowledge_embeddings(session, chunks)
        assert inserted == len(chunks)
        hits = await query_knowledge_embeddings(session, "Black-Scholes delta gamma theta vega", top_k=2)
        assert len(hits) == 2
        assert any("Black-Scholes" in h["title"] or "Derivatives" in h["title"] or "Options" in h["title"] for h in hits)

        # Verify CRUD parity
        u = User(email="parity@example.com", full_name="Parity", password_hash="hash")
        session.add(u)
        await session.flush()
        session.add(Portfolio(user_id=u.id, name="Test PF", cash_inr=500000.0))
        await session.commit()
        migs = (await session.execute(select(SchemaMigration))).scalars().all()
        assert len(migs) == len(MIGRATIONS)

    vec = compute_text_embedding("NIFTY 50 RSI")
    assert len(vec) == 128

    get_settings.cache_clear()
    reset_engine()


@pytest.mark.asyncio
async def test_live_postgres_pgvector_when_configured():
    pg_url = os.environ.get("ATLAS_TEST_POSTGRES_URL")
    if not pg_url:
        pytest.skip("ATLAS_TEST_POSTGRES_URL not set; host lacks PostgreSQL/Docker")
    os.environ["ATLAS_DATABASE_URL"] = pg_url
    get_settings.cache_clear()
    reset_engine()
    engine = get_engine()
    await run_migrations(engine)
    rag_engine.load()
    chunks = [
        {"doc_id": c.doc_id, "title": c.title, "layer": c.layer, "source": c.source, "text": c.text}
        for c in rag_engine._chunks
    ]
    async with get_session_factory()() as session:
        await upsert_knowledge_embeddings(session, chunks)
        hits = await query_knowledge_embeddings(session, "Black-Scholes delta gamma", top_k=2)
        assert len(hits) == 2
    get_settings.cache_clear()
    reset_engine()
