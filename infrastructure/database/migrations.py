from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from atlas_infra.database.models import Base, SchemaMigration
from atlas_infra.database.session import get_session_factory


MIGRATIONS: list[tuple[str, str]] = [
    ("001_initial_schema", "Create core user, portfolio, paper trading, broker, AI, and audit tables"),
    ("002_pgvector_knowledge_embeddings", "Ensure pgvector extension and 128-d vector column on PostgreSQL"),
    ("003_obsidian_trails_corporate_actions_health", "Add research_trails, chart_drawings, corporate_actions, ingestion_jobs, quality_issues, recovery_code"),
    ("004_thesis_forecast_journal_security", "Upgrade journal_entries for Trading Mirror/Screenshots, add thesis_records, forecast_records, email_verified, two_factor_enabled"),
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
            ucols = {r[1] for r in (await conn.execute(text("PRAGMA table_info(users)"))).all()}
            for col_name, ddl in (
                ("recovery_code_hash", "TEXT DEFAULT ''"),
                ("email_verified", "BOOLEAN DEFAULT 1"),
                ("two_factor_enabled", "BOOLEAN DEFAULT 0"),
                ("totp_secret_encrypted", "TEXT DEFAULT ''"),
                ("depth_preference", "VARCHAR(16) DEFAULT 'beginner'"),
                ("public_mode_pref", "BOOLEAN DEFAULT 0"),
            ):
                if col_name not in ucols:
                    await conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {ddl}"))

            jcols = {r[1] for r in (await conn.execute(text("PRAGMA table_info(journal_entries)"))).all()}
            for col_name, ddl in (
                ("side", "VARCHAR(8) DEFAULT 'LONG'"),
                ("entry_date", "VARCHAR(32) DEFAULT ''"),
                ("exit_date", "VARCHAR(32) DEFAULT ''"),
                ("entry_price", "FLOAT DEFAULT 0.0"),
                ("exit_price", "FLOAT DEFAULT 0.0"),
                ("quantity", "FLOAT DEFAULT 0.0"),
                ("pnl_inr", "FLOAT DEFAULT 0.0"),
                ("holding_days", "INTEGER DEFAULT 0"),
                ("weekday", "VARCHAR(16) DEFAULT ''"),
                ("setup_tag", "VARCHAR(64) DEFAULT 'Breakout'"),
                ("mistake_tags_json", "TEXT DEFAULT '[]'"),
                ("screenshot_data_url", "TEXT DEFAULT ''"),
            ):
                if col_name not in jcols:
                    await conn.execute(text(f"ALTER TABLE journal_entries ADD COLUMN {col_name} {ddl}"))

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
