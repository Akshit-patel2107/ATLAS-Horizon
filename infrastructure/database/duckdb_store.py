from pathlib import Path
from typing import Optional
import duckdb

from atlas_api.core.config import get_settings


class DuckDBMarketStore:
    """In-process DuckDB + Parquet engine for historical market research."""

    def __init__(self, db_path: Optional[str] = None, parquet_dir: Optional[str] = None, historical_dir: Optional[str] = None):
        settings = get_settings()
        self.db_path = Path(db_path or settings.duckdb_path)
        self.parquet_dir = Path(parquet_dir or settings.parquet_dir)
        self.historical_dir = Path(historical_dir or settings.historical_dir)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.parquet_dir.mkdir(parents=True, exist_ok=True)
        self._initialized = False

    def _connect(self) -> duckdb.DuckDBPyConnection:
        return duckdb.connect(str(self.db_path))

    def sync_historical_csvs_to_parquet(self) -> int:
        if not self.historical_dir.exists():
            return 0
        csv_files = sorted(self.historical_dir.glob("*.csv"))
        if not csv_files:
            return 0
        con = self._connect()
        try:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS ohlcv_history (
                    slug VARCHAR,
                    timestamp_utc VARCHAR,
                    timestamp_ist VARCHAR,
                    date_ist VARCHAR,
                    open DOUBLE,
                    high DOUBLE,
                    low DOUBLE,
                    close DOUBLE,
                    volume BIGINT,
                    source VARCHAR
                )
                """
            )
            con.execute("DELETE FROM ohlcv_history")
            loaded = 0
            for csv_path in csv_files:
                slug = csv_path.stem
                pq_out = (self.parquet_dir / f"{slug}.parquet").as_posix()
                csv_posix = csv_path.as_posix()
                con.execute(
                    f"""
                    INSERT INTO ohlcv_history
                    SELECT '{slug}' AS slug, timestamp_utc, timestamp_ist, date_ist,
                           CAST(open AS DOUBLE), CAST(high AS DOUBLE), CAST(low AS DOUBLE),
                           CAST(close AS DOUBLE), CAST(volume AS BIGINT), source
                    FROM read_csv_auto('{csv_posix}', header=true)
                    """
                )
                con.execute(
                    f"COPY (SELECT * FROM ohlcv_history WHERE slug = '{slug}') TO '{pq_out}' (FORMAT PARQUET)"
                )
                loaded += 1
            self._initialized = True
            return loaded
        finally:
            con.close()

    def query_candles(self, slug: str, limit: int = 365) -> list[dict]:
        if not self._initialized:
            self.sync_historical_csvs_to_parquet()
        pq_path = self.parquet_dir / f"{slug}.parquet"
        con = self._connect()
        try:
            if pq_path.exists():
                rows = con.execute(
                    f"""
                    SELECT timestamp_utc, timestamp_ist, date_ist, open, high, low, close, volume, source
                    FROM read_parquet('{pq_path.as_posix()}')
                    ORDER BY timestamp_utc ASC
                    """
                ).fetchall()
            else:
                rows = con.execute(
                    "SELECT timestamp_utc, timestamp_ist, date_ist, open, high, low, close, volume, source FROM ohlcv_history WHERE slug = ? ORDER BY timestamp_utc ASC",
                    [slug],
                ).fetchall()
            if limit and len(rows) > limit:
                rows = rows[-limit:]
            return [
                {
                    "timestamp": r[0],
                    "timestampIst": r[1],
                    "dateIst": r[2],
                    "open": float(r[3]),
                    "high": float(r[4]),
                    "low": float(r[5]),
                    "close": float(r[6]),
                    "volume": int(r[7]),
                    "source": r[8],
                }
                for r in rows
            ]
        finally:
            con.close()


duckdb_store = DuckDBMarketStore()
