import shutil
from datetime import datetime, timezone
from pathlib import Path
from atlas_api.core.config import get_settings
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


def run_after_close_jobs() -> dict:
    """
    After-close EOD pipeline job:
    1. Ingest NSE/BSE UDiFF bhavcopies + Delivery + Indices + FO into DuckDB + Parquet.
    2. Create timestamped SQLite & DuckDB backup snapshot.
    """
    settings = get_settings()
    ingest_res = bhavcopy_pipeline.ingest_all()
    backup_dir = Path(settings.backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)

    ts_tag = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backed_up = []
    if settings.database_url.startswith("sqlite"):
        db_path = Path(settings.database_url.split("///", 1)[-1])
        if db_path.exists():
            dst = backup_dir / f"atlas_horizon_{ts_tag}.db"
            shutil.copy2(db_path, dst)
            backed_up.append(str(dst))
    duck_path = Path(settings.duckdb_path)
    if duck_path.exists():
        dst_d = backup_dir / f"atlas_market_{ts_tag}.duckdb"
        shutil.copy2(duck_path, dst_d)
        backed_up.append(str(dst_d))

    return {"ingestion": ingest_res, "backups": backed_up}
