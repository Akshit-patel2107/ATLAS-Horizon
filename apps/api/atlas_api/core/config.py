from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[4]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="ATLAS_",
        env_file=str(ROOT_DIR / ".env"),
        extra="ignore",
    )

    env: str = "development"
    secret_key: str = "atlas-dev-only-change-in-production-32-bytes-key"
    encryption_key: str = ""
    access_token_minutes: int = 60
    refresh_token_days: int = 14

    database_url: str = f"sqlite+aiosqlite:///{(ROOT_DIR / 'data' / 'atlas_horizon.db').as_posix()}"
    duckdb_path: str = str(ROOT_DIR / "data" / "atlas_market.duckdb")
    parquet_dir: str = str(ROOT_DIR / "data" / "parquet")
    historical_dir: str = str(ROOT_DIR / "data" / "historical")
    knowledge_dir: str = str(ROOT_DIR / "data" / "knowledge")

    primary_provider: str = "csv"
    public_provider_enabled: bool = True
    synthetic_provider_enabled: bool = True
    simulate_stale_provider: bool = False

    ai_provider: str = "ollama"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:7b"
    openai_base_url: str = ""
    openai_api_key: str = ""
    openai_model: str = ""

    rate_limit_requests: int = 240
    rate_limit_window_seconds: int = 60


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
