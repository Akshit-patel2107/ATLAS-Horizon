from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from atlas_infra.database.models import Base, SchemaMigration
from atlas_infra.database.session import get_session_factory


MIGRATIONS: list[tuple[str, str]] = [
    ("001_initial_schema", "Create core user, portfolio, paper trading, broker, AI, and audit tables"),
    ("002_pgvector_knowledge_embeddings", "Ensure pgvector extension and 128-d vector column on PostgreSQL"),
]


async def run_migrations(engine: AsyncEngine) -> list[str]:
    """
    Idempotent schema migration runner supporting both PostgreSQL 16 + pgvector
    and local SQLite fallback via identical SQLAlchemy models.
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        dialect = conn.dialect.name
        if dialect == "postgresql":
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            await conn.execute(
                text(
                    "ALTER TABLE knowledge_embeddings "
                    "ADD COLUMN IF NOT EXISTS embedding vector(128)"
                )
            )

    factory = get_session_factory()
    newly_applied: list[str] = []
    async with factory() as session:
        existing = {
            row[0]
            for row in (await session.execute(select(SchemaMigration.version))).all()
        }
        for version, desc in MIGRATIONS:
            if version not in existing:
                session.add(SchemaMigration(version=version, description=desc))
                newly_applied.append(version)
        await session.commit()
    return newly_applied
