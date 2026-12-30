import csv
import glob
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
import duckdb

from atlas_api.core.config import get_settings

# Sector classification lookup for key NSE indices & major liquid NSE/BSE equities
KNOWN_SECTORS: dict[str, str] = {
    "RELIANCE": "Energy", "ONGC": "Energy", "NTPC": "Energy", "POWERGRID": "Energy", "COALINDIA": "Energy",
    "IOC": "Energy", "BPCL": "Energy", "GAIL": "Energy", "TATAPOWER": "Energy", "ADANIGREEN": "Energy",
    "ADANIENSOL": "Energy", "JSWENERGY": "Energy", "NHPC": "Energy", "SJVN": "Energy", "PETRONET": "Energy",
    "TCS": "Information Technology", "INFY": "Information Technology", "WIPRO": "Information Technology",
    "HCLTECH": "Information Technology", "TECHM": "Information Technology", "LTIM": "Information Technology",
    "PERSISTENT": "Information Technology", "COFORGE": "Information Technology", "MPHASIS": "Information Technology",
    "TATAELXSI": "Information Technology", "KPITTECH": "Information Technology", "OFSS": "Information Technology",
    "HDFCBANK": "Banking", "ICICIBANK": "Banking", "SBIN": "Banking", "KOTAKBANK": "Banking", "AXISBANK": "Banking",
    "INDUSINDBK": "Banking", "BANKBARODA": "Banking", "PNB": "Banking", "CANBK": "Banking", "UNIONBANK": "Banking",
    "IDFCFIRSTB": "Banking", "FEDERALBNK": "Banking", "AUBANK": "Banking", "YESBANK": "Banking", "INDIANB": "Banking",
    "BAJFINANCE": "Financial Services", "BAJAJFINSV": "Financial Services", "JIOFIN": "Financial Services",
    "SHRIRAMFIN": "Financial Services", "CHOLAFIN": "Financial Services", "MUTHOOTFIN": "Financial Services",
    "SBILIFE": "Financial Services", "HDFCLIFE": "Financial Services", "ICICIPRULI": "Financial Services",
    "PFC": "Financial Services", "RECLTD": "Financial Services", "IRFC": "Financial Services", "HDFCAMC": "Financial Services",
    "BSE": "Financial Services", "MCX": "Financial Services", "CDSL": "Financial Services", "ANGELONE": "Financial Services",
    "GROWW": "Financial Services",
    "BHARTIARTL": "Telecom", "INDUSTOWER": "Telecom", "IDEA": "Telecom", "TATACOMM": "Telecom",
    "ITC": "Consumer Staples", "HINDUNILVR": "Consumer Staples", "NESTLEIND": "Consumer Staples",
    "TATACONSUM": "Consumer Staples", "BRITANNIA": "Consumer Staples", "DABUR": "Consumer Staples",
    "MARICO": "Consumer Staples", "GODREJCP": "Consumer Staples", "COLPAL": "Consumer Staples", "VARUN": "Consumer Staples", "VBL": "Consumer Staples",
    "TITAN": "Consumer Discretionary", "TRENT": "Consumer Discretionary", "ASIANPAINT": "Consumer Discretionary",
    "INDHOTEL": "Consumer Discretionary", "DIXON": "Consumer Discretionary", "HAVELLS": "Consumer Discretionary",
    "ZOMATO": "Consumer Discretionary", "ETERNAL": "Consumer Discretionary", "DMART": "Consumer Discretionary",
    "LT": "Infrastructure & Capital Goods", "ADANIPORTS": "Infrastructure & Capital Goods", "SIEMENS": "Infrastructure & Capital Goods",
    "ABB": "Infrastructure & Capital Goods", "HAL": "Defense & Aerospace", "BEL": "Defense & Aerospace",
    "MAZDOCK": "Defense & Aerospace", "BHEL": "Infrastructure & Capital Goods", "CGPOWER": "Infrastructure & Capital Goods",
    "INDIGO": "Infrastructure & Capital Goods", "GMRAIRPORT": "Infrastructure & Capital Goods",
    "MARUTI": "Automobile", "TATAMOTORS": "Automobile", "TMPV": "Automobile", "M&M": "Automobile",
    "BAJAJ-AUTO": "Automobile", "EICHERMOT": "Automobile", "HEROMOTOCO": "Automobile", "TVSMOTOR": "Automobile",
    "MOTHERSON": "Automobile", "BHARATFORG": "Automobile",
    "SUNPHARMA": "Healthcare", "DRREDDY": "Healthcare", "CIPLA": "Healthcare", "DIVISLAB": "Healthcare",
    "APOLLOHOSP": "Healthcare", "MAXHEALTH": "Healthcare", "LUPIN": "Healthcare", "AUROPHARMA": "Healthcare",
    "LAURUSLABS": "Healthcare", "TORNTPHARM": "Healthcare", "ZYDUSLIFE": "Healthcare",
    "TATASTEEL": "Metals & Mining", "JSWSTEEL": "Metals & Mining", "HINDALCO": "Metals & Mining",
    "VEDL": "Metals & Mining", "JINDALSTEL": "Metals & Mining", "NMDC": "Metals & Mining", "SAIL": "Metals & Mining",
    "ULTRACEMCO": "Materials & Chemicals", "GRASIM": "Materials & Chemicals", "AMBUJACEM": "Materials & Chemicals",
    "PIDILITIND": "Materials & Chemicals", "SRF": "Materials & Chemicals", "UPL": "Materials & Chemicals",
    "DLF": "Real Estate", "LODHA": "Real Estate", "GODREJPROP": "Real Estate", "OBEROIRLTY": "Real Estate",
}


def _classify_sector(sym: str, itype: str, seg: str) -> str:
    if sym in KNOWN_SECTORS:
        return KNOWN_SECTORS[sym]
    if itype == "ETF":
        return "ETFs & Index Funds"
    if seg == "SME":
        return "SME Equities"
    if itype == "DEBT_OTHER":
        return "Debt & Sovereign"
    return "Broad Equities (Unmapped)"

INDEX_SECTOR_MAP: dict[str, str] = {
    "Nifty 50": "Broad Market",
    "Nifty Next 50": "Broad Market",
    "Nifty 100": "Broad Market",
    "Nifty 200": "Broad Market",
    "Nifty 500": "Broad Market",
    "Nifty Midcap 50": "Broad Market",
    "NIFTY Midcap 100": "Broad Market",
    "NIFTY Smallcap 100": "Broad Market",
    "Nifty Bank": "Banking",
    "Nifty Financial Services": "Financial Services",
    "Nifty IT": "Information Technology",
    "Nifty Auto": "Automobile",
    "Nifty Pharma": "Healthcare",
    "Nifty FMCG": "Consumer Staples",
    "Nifty Metal": "Metals & Mining",
    "Nifty Energy": "Energy",
    "Nifty Realty": "Real Estate",
    "Nifty Infra": "Infrastructure",
    "Nifty PSU Bank": "Banking",
    "Nifty Media": "Media",
    "Nifty Consumption": "Consumer",
    "Nifty PSE": "Public Sector",
    "India VIX": "Volatility",
}


def _slug_index(name: str) -> str:
    return "IDX:" + "".join(ch for ch in name.upper() if ch.isalnum())


class BhavcopyPipeline:
    """
    Official NSE/BSE UDiFF Bhavcopy + Indices + Delivery pipeline.
    Stages: raw -> validate -> normalise -> split/bonus adjustment (keeping raw + adj) -> Parquet + DuckDB -> reconcile.
    """

    def __init__(self, db_path: Optional[str] = None, parquet_dir: Optional[str] = None, bhavcopy_dir: Optional[str] = None):
        settings = get_settings()
        self.db_path = Path(db_path or settings.duckdb_path)
        self.parquet_dir = Path(parquet_dir or settings.parquet_dir)
        self.bhavcopy_dir = Path(bhavcopy_dir or settings.bhavcopy_dir)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.parquet_dir.mkdir(parents=True, exist_ok=True)
        self._last_report: dict = {}

    def _connect(self) -> duckdb.DuckDBPyConnection:
        return duckdb.connect(str(self.db_path))

    def ensure_schema(self, con: duckdb.DuckDBPyConnection) -> None:
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS security_master (
                isin VARCHAR PRIMARY KEY,
                nse_symbol VARCHAR,
                bse_code VARCHAR,
                bse_symbol VARCHAR,
                name VARCHAR,
                segment VARCHAR,
                series VARCHAR,
                instrument_type VARCHAR,
                sector VARCHAR,
                lot_size INTEGER,
                tick_size DOUBLE,
                has_fno BOOLEAN,
                status VARCHAR,
                source VARCHAR,
                updated_at VARCHAR
            )
            """
        )
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS daily_bars (
                isin VARCHAR,
                exchange VARCHAR,
                symbol VARCHAR,
                trade_date VARCHAR,
                open DOUBLE,
                high DOUBLE,
                low DOUBLE,
                close DOUBLE,
                adj_close DOUBLE,
                prev_close DOUBLE,
                volume BIGINT,
                turnover_inr DOUBLE,
                deliv_qty BIGINT,
                deliv_pct DOUBLE,
                source VARCHAR,
                quality VARCHAR,
                PRIMARY KEY (isin, exchange, trade_date)
            )
            """
        )
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS index_bars (
                index_id VARCHAR,
                index_name VARCHAR,
                trade_date VARCHAR,
                open DOUBLE,
                high DOUBLE,
                low DOUBLE,
                close DOUBLE,
                points_change DOUBLE,
                change_pct DOUBLE,
                volume BIGINT,
                turnover_cr DOUBLE,
                pe DOUBLE,
                pb DOUBLE,
                div_yield DOUBLE,
                source VARCHAR,
                PRIMARY KEY (index_id, trade_date)
            )
            """
        )
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS fo_snapshots (
                trad_dt VARCHAR,
                fin_instrm_tp VARCHAR,
                symbol VARCHAR,
                expiry VARCHAR,
                strike DOUBLE,
                option_type VARCHAR,
                contract_name VARCHAR,
                open DOUBLE,
                high DOUBLE,
                low DOUBLE,
                close DOUBLE,
                settle_price DOUBLE,
                underlying_price DOUBLE,
                oi BIGINT,
                oi_change BIGINT,
                volume BIGINT,
                lot_size INTEGER,
                source VARCHAR
            )
            """
        )
        con.execute(
            """
            CREATE TABLE IF NOT EXISTS corp_actions_adjustments (
                isin VARCHAR,
                ex_date VARCHAR,
                action_type VARCHAR,
                factor DOUBLE,
                notes VARCHAR
            )
            """
        )

    def ingest_all(self) -> dict:
        if not self.bhavcopy_dir.exists():
            return {"status": "EMPTY", "detail": "No raw bhavcopy directory found"}

        con = self._connect()
        try:
            self.ensure_schema(con)
            con.execute("DELETE FROM daily_bars")
            con.execute("DELETE FROM index_bars")
            con.execute("DELETE FROM fo_snapshots")
            con.execute("DELETE FROM security_master")

            now_iso = datetime.now(timezone.utc).isoformat()
            quarantined: list[dict] = []
            nse_cm_files = sorted(self.bhavcopy_dir.glob("BhavCopy_NSE_CM_*.csv"))
            bse_cm_files = sorted(self.bhavcopy_dir.glob("BhavCopy_BSE_CM_*.csv"))
            deliv_files = sorted(self.bhavcopy_dir.glob("sec_bhavdata_full_*.csv"))
            ind_files = sorted(self.bhavcopy_dir.glob("ind_close_all_*.csv"))
            fo_files = sorted(self.bhavcopy_dir.glob("BhavCopy_NSE_FO_*.csv"))

            # Build delivery lookup (symbol, series, YYYY-MM-DD) -> (deliv_qty, deliv_pct)
            deliv_map: dict[tuple[str, str, str], tuple[int, float]] = {}
            for df in deliv_files:
                with df.open("r", encoding="utf-8", errors="ignore") as f:
                    for row in csv.DictReader(f):
                        sym = (row.get("SYMBOL") or "").strip()
                        srs = (row.get(" SERIES") or row.get("SERIES") or "").strip()
                        d_raw = (row.get(" DATE1") or row.get("DATE1") or "").strip()
                        try:
                            dt = datetime.strptime(d_raw, "%d-%b-%Y").strftime("%Y-%m-%d")
                            dq = int(float((row.get(" DELIV_QTY") or row.get("DELIV_QTY") or "0").strip().replace("-", "0") or 0))
                            dp = float((row.get(" DELIV_PER") or row.get("DELIV_PER") or "0").strip().replace("-", "0") or 0)
                            deliv_map[(sym, srs, dt)] = (dq, dp)
                        except Exception:
                            continue

            # F&O symbol set from FO bhavcopy
            fno_symbols: set[str] = set()
            fo_rows = []
            for ff in fo_files:
                with ff.open("r", encoding="utf-8", errors="ignore") as f:
                    for row in csv.DictReader(f):
                        sym = (row.get("TckrSymb") or "").strip()
                        fno_symbols.add(sym)
                        try:
                            fo_rows.append((
                                (row.get("TradDt") or "").strip(),
                                (row.get("FinInstrmTp") or "").strip(),
                                sym,
                                (row.get("XpryDt") or "").strip(),
                                float(row.get("StrkPric") or 0.0),
                                (row.get("OptnTp") or "").strip(),
                                (row.get("FinInstrmNm") or "").strip(),
                                float(row.get("OpnPric") or 0.0),
                                float(row.get("HghPric") or 0.0),
                                float(row.get("LwPric") or 0.0),
                                float(row.get("ClsPric") or 0.0),
                                float(row.get("SttlmPric") or 0.0),
                                float(row.get("UndrlygPric") or 0.0),
                                int(float(row.get("OpnIntrst") or 0)),
                                int(float(row.get("ChngInOpnIntrst") or 0)),
                                int(float(row.get("TtlTradgVol") or 0)),
                                int(float(row.get("NewBrdLotQty") or 1)),
                                f"NSE UDiFF FO Bhavcopy ({ff.name})",
                            ))
                        except Exception:
                            continue
            if fo_rows:
                import pandas as pd
                fo_df = pd.DataFrame(
                    fo_rows,
                    columns=[
                        "trad_dt", "fin_instrm_tp", "symbol", "expiry", "strike", "option_type",
                        "contract_name", "open", "high", "low", "close", "settle_price",
                        "underlying_price", "oi", "oi_change", "volume", "lot_size", "source",
                    ],
                )
                con.register("fo_df", fo_df)
                con.execute("INSERT INTO fo_snapshots SELECT * FROM fo_df")

            master: dict[str, dict] = {}
            bar_rows = []

            def _ingest_cm(files: list[Path], exch: str):
                for fp in files:
                    with fp.open("r", encoding="utf-8", errors="ignore") as f:
                        for row in csv.DictReader(f):
                            isin = (row.get("ISIN") or "").strip()
                            sym = (row.get("TckrSymb") or "").strip()
                            srs = (row.get("SctySrs") or "").strip()
                            name = (row.get("FinInstrmNm") or sym).strip()
                            tdt = (row.get("TradDt") or "").strip()
                            code = (row.get("FinInstrmId") or "").strip()
                            if not isin or not tdt:
                                continue
                            try:
                                op = float(row.get("OpnPric") or 0)
                                hi = float(row.get("HghPric") or 0)
                                lo = float(row.get("LwPric") or 0)
                                cl = float(row.get("ClsPric") or 0)
                                prev = float(row.get("PrvsClsgPric") or 0)
                                vol = int(float(row.get("TtlTradgVol") or 0))
                                val = float(row.get("TtlTrfVal") or 0)
                                lot = int(float(row.get("NewBrdLotQty") or 1))
                            except Exception:
                                quarantined.append({"isin": isin, "date": tdt, "code": "PARSE_ERROR", "message": f"Invalid numeric fields in {fp.name}"})
                                continue

                            # Validate OHLC invariant: high >= open,close >= low
                            if min(op, hi, lo, cl) <= 0 or hi < max(op, cl, lo) or lo > min(op, cl, hi):
                                quarantined.append({"isin": isin, "date": tdt, "code": "INVALID_OHLC", "message": f"{exch} {sym} failed OHLC check"})
                                continue

                            # Classify instrument type & segment
                            if "ETF" in name.upper() or "BEES" in sym.upper():
                                itype = "ETF"
                                seg = "ETF"
                            elif srs in ("SM", "ST", "M"):
                                itype = "EQ"
                                seg = "SME"
                            elif srs in ("EQ", "BE", "A", "B", "T", "X", "Z"):
                                itype = "EQ"
                                seg = "MAINBOARD"
                            else:
                                itype = "DEBT_OTHER"
                                seg = srs or "OTHER"

                            rec = master.get(isin)
                            if rec is None:
                                rec = {
                                    "isin": isin,
                                    "nse_symbol": sym if exch == "NSE" else None,
                                    "bse_code": code if exch == "BSE" else None,
                                    "bse_symbol": sym if exch == "BSE" else None,
                                    "name": name,
                                    "segment": seg,
                                    "series": srs,
                                    "instrument_type": itype,
                                    "sector": _classify_sector(sym, itype, seg),
                                    "lot_size": lot,
                                    "tick_size": 0.05,
                                    "has_fno": sym in fno_symbols,
                                    "status": "ACTIVE",
                                    "source": f"{exch} UDiFF Bhavcopy",
                                    "updated_at": now_iso,
                                }
                                master[isin] = rec
                            else:
                                if exch == "NSE":
                                    rec["nse_symbol"] = sym
                                    rec["series"] = srs
                                    rec["has_fno"] = rec["has_fno"] or (sym in fno_symbols)
                                    if sym in KNOWN_SECTORS:
                                        rec["sector"] = KNOWN_SECTORS[sym]
                                else:
                                    rec["bse_code"] = code
                                    rec["bse_symbol"] = sym

                            dq, dp = deliv_map.get((sym, srs, tdt), (0, 0.0)) if exch == "NSE" else (0, 0.0)
                            bar_rows.append((
                                isin, exch, sym, tdt, op, hi, lo, cl, cl, prev, vol, val, dq, dp,
                                f"{exch} UDiFF Bhavcopy ({fp.name})", "VERIFIED"
                            ))

            _ingest_cm(nse_cm_files, "NSE")
            _ingest_cm(bse_cm_files, "BSE")

            if bar_rows:
                import pandas as pd
                bars_df = pd.DataFrame(
                    bar_rows,
                    columns=[
                        "isin", "exchange", "symbol", "trade_date", "open", "high", "low",
                        "close", "adj_close", "prev_close", "volume", "turnover_inr",
                        "deliv_qty", "deliv_pct", "source", "quality",
                    ],
                ).drop_duplicates(subset=["isin", "exchange", "trade_date"], keep="last")
                con.register("bars_df", bars_df)
                con.execute("INSERT OR REPLACE INTO daily_bars SELECT * FROM bars_df")

            # Index EOD ingest
            idx_rows = []
            for inf in ind_files:
                with inf.open("r", encoding="utf-8", errors="ignore") as f:
                    for row in csv.DictReader(f):
                        iname = (row.get("Index Name") or "").strip()
                        d_raw = (row.get("Index Date") or "").strip()
                        if not iname or not d_raw:
                            continue
                        try:
                            tdt = datetime.strptime(d_raw, "%d-%m-%Y").strftime("%Y-%m-%d")
                            def _f(k: str) -> Optional[float]:
                                v = (row.get(k) or "").strip()
                                return None if v in ("", "-") else float(v)
                            cl = _f("Closing Index Value")
                            if cl is None:
                                continue
                            op = _f("Open Index Value") or cl
                            hi = _f("High Index Value") or cl
                            lo = _f("Low Index Value") or cl
                            pts_chg = _f("Points Change") or 0.0
                            pct_chg = _f("Change(%)") or 0.0
                            vol_v = _f("Volume")
                            vol = int(vol_v) if vol_v is not None else 0
                            tcr = _f("Turnover (Rs. Cr.)") or 0.0
                            pe = _f("P/E")
                            pb = _f("P/B")
                            dy = _f("Div Yield")
                            iid = _slug_index(iname)
                            idx_rows.append((
                                iid, iname, tdt, op, hi, lo, cl, pts_chg, pct_chg, vol, tcr, pe, pb, dy,
                                f"NSE Indices EOD ({inf.name})"
                            ))
                            # Also add index into security_master for unified search
                            if iid not in master:
                                master[iid] = {
                                    "isin": iid,
                                    "nse_symbol": iname.upper().replace(" ", ""),
                                    "bse_code": None,
                                    "bse_symbol": None,
                                    "name": iname,
                                    "segment": "INDEX",
                                    "series": "IDX",
                                    "instrument_type": "IDX",
                                    "sector": INDEX_SECTOR_MAP.get(iname, "Index"),
                                    "lot_size": 75 if iname == "Nifty 50" else 1,
                                    "tick_size": 0.05,
                                    "has_fno": iname in ("Nifty 50", "Nifty Bank", "Nifty Financial Services"),
                                    "status": "ACTIVE",
                                    "source": "NSE Indices EOD",
                                    "updated_at": now_iso,
                                }
                        except Exception:
                            continue
            if idx_rows:
                import pandas as pd
                idx_df = pd.DataFrame(
                    idx_rows,
                    columns=[
                        "index_id", "index_name", "trade_date", "open", "high", "low", "close",
                        "points_change", "change_pct", "volume", "turnover_cr", "pe", "pb", "div_yield", "source",
                    ],
                ).drop_duplicates(subset=["index_id", "trade_date"], keep="last")
                con.register("idx_df", idx_df)
                con.execute("INSERT OR REPLACE INTO index_bars SELECT * FROM idx_df")

            if master:
                import pandas as pd
                m_df = pd.DataFrame(
                    [
                        (
                            m["isin"], m["nse_symbol"], m["bse_code"], m["bse_symbol"], m["name"],
                            m["segment"], m["series"], m["instrument_type"], m["sector"],
                            m["lot_size"], m["tick_size"], m["has_fno"], m["status"], m["source"], m["updated_at"]
                        )
                        for m in master.values()
                    ],
                    columns=[
                        "isin", "nse_symbol", "bse_code", "bse_symbol", "name",
                        "segment", "series", "instrument_type", "sector",
                        "lot_size", "tick_size", "has_fno", "status", "source", "updated_at",
                    ],
                )
                con.register("m_df", m_df)
                con.execute("INSERT OR REPLACE INTO security_master SELECT * FROM m_df")

            # Apply any corporate-action adjustments on daily_bars (keeping close unadjusted & adj_close adjusted)
            actions = con.execute("SELECT isin, ex_date, factor FROM corp_actions_adjustments").fetchall()
            for a_isin, ex_dt, factor in actions:
                if factor and factor > 0:
                    con.execute(
                        "UPDATE daily_bars SET adj_close = close * ? WHERE isin = ? AND trade_date < ?",
                        [factor, a_isin, ex_dt],
                    )

            # Reconcile NSE vs BSE close on overlapping ISINs for latest shared date
            mismatches = con.execute(
                """
                SELECT n.isin, n.symbol, n.trade_date, n.close AS nse_close, b.close AS bse_close,
                       ABS(n.close - b.close) / NULLIF(n.close, 0) * 100.0 AS diff_pct
                FROM daily_bars n
                JOIN daily_bars b ON n.isin = b.isin AND n.trade_date = b.trade_date
                WHERE n.exchange = 'NSE' AND b.exchange = 'BSE'
                  AND ABS(n.close - b.close) / NULLIF(n.close, 0) * 100.0 > 1.5
                """
            ).fetchall()

            # Export Parquet snapshots
            con.execute(f"COPY daily_bars TO '{(self.parquet_dir / 'daily_bars.parquet').as_posix()}' (FORMAT PARQUET)")
            con.execute(f"COPY index_bars TO '{(self.parquet_dir / 'index_bars.parquet').as_posix()}' (FORMAT PARQUET)")
            con.execute(f"COPY fo_snapshots TO '{(self.parquet_dir / 'fo_snapshots.parquet').as_posix()}' (FORMAT PARQUET)")

            counts = {
                "security_master": con.execute("SELECT COUNT(*) FROM security_master").fetchone()[0],
                "daily_bars": con.execute("SELECT COUNT(*) FROM daily_bars").fetchone()[0],
                "index_bars": con.execute("SELECT COUNT(*) FROM index_bars").fetchone()[0],
                "fo_snapshots": con.execute("SELECT COUNT(*) FROM fo_snapshots").fetchone()[0],
                "quarantined": len(quarantined),
                "nse_bse_mismatches": len(mismatches),
                "mismatch_samples": [
                    {"isin": m[0], "symbol": m[1], "date": m[2], "nseClose": m[3], "bseClose": m[4], "diffPct": round(m[5], 2)}
                    for m in mismatches[:20]
                ],
                "quarantined_samples": quarantined[:20],
                "ran_at": now_iso,
            }
            self._last_report = counts
            return counts
        finally:
            con.close()

    def apply_corporate_action(self, *, isin: str, ex_date: str, action_type: str, ratio_num: float, ratio_den: float, notes: str = "") -> dict:
        factor = ratio_den / ratio_num if ratio_num > 0 else 1.0
        con = self._connect()
        try:
            self.ensure_schema(con)
            con.execute("INSERT INTO corp_actions_adjustments VALUES (?,?,?,?,?)", [isin, ex_date, action_type, factor, notes])
            con.execute(
                "UPDATE daily_bars SET adj_close = close * ? WHERE isin = ? AND trade_date < ?",
                [factor, isin, ex_date],
            )
            return {"isin": isin, "ex_date": ex_date, "factor": factor, "applied": True}
        finally:
            con.close()


bhavcopy_pipeline = BhavcopyPipeline()
