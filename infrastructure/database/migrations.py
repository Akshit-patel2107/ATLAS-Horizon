from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from atlas_infra.database.models import Base, SchemaMigration
from atlas_infra.database.session import get_session_factory


MIGRATIONS: list[tuple[str, str]] = [
    ("001_initial_schema", "Create core user, portfolio, paper trading, broker, AI, and audit tables"),
    ("002_pgvector_knowledge_embeddings", "Ensure pgvector extension and 128-d vector column on PostgreSQL"),
    ("003_obsidian_trails_corporate_actions_health", "Add research_trails, chart_drawings, corporate_actions, ingestion_jobs, quality_issues, recovery_code"),
]


async def run_migrations(engine: AsyncEngine) -> list[str]:
    """
    Idempotent schema migration runner supporting SQLite (Personal Mode)
    and PostgreSQL 16 + pgvector (Public Deployment).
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
        elif dialect == "sqlite":
            cols = {r[1] for r in (await conn.execute(text("PRAGMA table_info(users)"))).all()}
            if "recovery_code_hash" not in cols:
                await conn.execute(text("ALTER TABLE users ADD COLUMN recovery_code_hash TEXT DEFAULT ''"))
            if "depth_preference" not in cols:
                await conn.execute(text("ALTER TABLE users ADD COLUMN depth_preference VARCHAR(16) DEFAULT 'beginner'"))
            if "public_mode_pref" not in cols:
                await conn.execute(text("ALTER TABLE users ADD COLUMN public_mode_pref BOOLEAN DEFAULT 0"))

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
