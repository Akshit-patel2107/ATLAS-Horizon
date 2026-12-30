from typing import Optional
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


class SecurityMaster:
    """
    ISIN-keyed Security Master mapping NSE symbols, BSE scrip codes, and broker tokens.
    Covers mainboard, SME, ETFs, indices, and F&O contracts.
    """

    def search(self, query: str = "", limit: int = 50, instrument_type: Optional[str] = None) -> list[dict]:
        con = bhavcopy_pipeline._connect()
        try:
            bhavcopy_pipeline.ensure_schema(con)
            q = query.strip().upper()
            sql = """
                SELECT isin, nse_symbol, bse_code, bse_symbol, name, segment, series,
                       instrument_type, sector, lot_size, tick_size, has_fno, status, source
                FROM security_master
                WHERE 1=1
            """
            params: list = []
            if instrument_type:
                sql += " AND instrument_type = ?"
                params.append(instrument_type.upper())
            if q:
                sql += """
                    AND (
                        UPPER(isin) LIKE ?
                        OR UPPER(COALESCE(nse_symbol, '')) LIKE ?
                        OR UPPER(COALESCE(bse_code, '')) LIKE ?
                        OR UPPER(COALESCE(bse_symbol, '')) LIKE ?
                        OR UPPER(name) LIKE ?
                    )
                """
                like = f"%{q}%"
                params.extend([like, like, like, like, like])
            sql += """
                ORDER BY
                    CASE WHEN UPPER(isin) = ? THEN 0
                         WHEN UPPER(COALESCE(nse_symbol, '')) = ? THEN 1
                         WHEN UPPER(COALESCE(bse_code, '')) = ? THEN 2
                         WHEN instrument_type = 'IDX' THEN 3
                         WHEN segment = 'MAINBOARD' THEN 4
                         ELSE 5 END,
                    has_fno DESC,
                    name ASC
                LIMIT ?
            """
            params.extend([q, q, q, limit])
            rows = con.execute(sql, params).fetchall()
            return [
                {
                    "isin": r[0],
                    "instrumentId": r[0],
                    "nseSymbol": r[1],
                    "bseCode": r[2],
                    "bseSymbol": r[3],
                    "symbol": r[1] or r[3] or r[0],
                    "name": r[4],
                    "segment": r[5],
                    "series": r[6],
                    "instrumentType": r[7],
                    "sector": r[8],
                    "lotSize": r[9],
                    "tickSize": r[10],
                    "hasFno": bool(r[11]),
                    "status": r[12],
                    "source": r[13],
                }
                for r in rows
            ]
        finally:
            con.close()

    def resolve(self, identifier: str) -> Optional[dict]:
        key = identifier.strip().upper()
        # Handle legacy NSE:EQ:SYMBOL or NSE:IDX:NIFTY50 IDs cleanly
        if key.startswith("NSE:IDX:"):
            key = key.replace("NSE:IDX:", "").replace("NIFTY50", "NIFTY 50").replace("NIFTYBANK", "NIFTY BANK")
        elif key.startswith("NSE:EQ:") or key.startswith("BSE:EQ:"):
            key = key.split(":")[-1]
        elif key == "NIFTY" or key == "NIFTY50":
            key = "NIFTY 50"

        con = bhavcopy_pipeline._connect()
        try:
            bhavcopy_pipeline.ensure_schema(con)
            row = con.execute(
                """
                SELECT isin, nse_symbol, bse_code, bse_symbol, name, segment, series,
                       instrument_type, sector, lot_size, tick_size, has_fno, status, source
                FROM security_master
                WHERE UPPER(isin) = ? OR UPPER(COALESCE(nse_symbol,'')) = ? OR UPPER(COALESCE(bse_code,'')) = ? OR UPPER(name) = ?
                LIMIT 1
                """,
                [key, key, key, key],
            ).fetchone()
            if not row:
                hits = self.search(key, limit=1)
                return hits[0] if hits else None
            return {
                "isin": row[0],
                "instrumentId": row[0],
                "nseSymbol": row[1],
                "bseCode": row[2],
                "bseSymbol": row[3],
                "symbol": row[1] or row[3] or row[0],
                "name": row[4],
                "segment": row[5],
                "series": row[6],
                "instrumentType": row[7],
                "sector": row[8],
                "lotSize": row[9],
                "tickSize": row[10],
                "hasFno": bool(row[11]),
                "status": row[12],
                "source": row[13],
            }
        finally:
            con.close()


security_master = SecurityMaster()
