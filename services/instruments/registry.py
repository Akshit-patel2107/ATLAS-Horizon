"""
Compatibility wrapper delegating instrument lookup to the ISIN-keyed SecurityMaster
backed by official NSE & BSE UDiFF Bhavcopies in DuckDB.
"""

from typing import Optional
from atlas_api.schemas import InstrumentSchema
from atlas_services.instruments.security_master import security_master


def _to_schema(d: dict) -> InstrumentSchema:
    itype = d["instrumentType"] if d["instrumentType"] in ("EQ", "IDX", "FUT", "OPT", "ETF", "MACRO") else "EQ"
    exch = "NSE" if (d.get("nseSymbol") or d["instrumentType"] == "IDX") else "BSE"
    return InstrumentSchema(
        instrumentId=d["isin"],
        exchange=exch,
        symbol=d["symbol"],
        tradingSymbol=f"{d['symbol']}-{d.get('series') or 'EQ'}",
        name=d["name"],
        instrumentType=itype,  # type: ignore[arg-type]
        sector=d.get("sector"),
        lotSize=d.get("lotSize") or 1,
        tickSize=d.get("tickSize") or 0.05,
        currency="INR",
        status=d.get("status") or "ACTIVE",
    )


class InstrumentRegistry:
    def list_all(self, instrument_type: Optional[str] = None, limit: int = 100) -> list[InstrumentSchema]:
        return [_to_schema(d) for d in security_master.search("", limit=limit, instrument_type=instrument_type)]

    def get(self, identifier: str) -> Optional[dict]:
        return security_master.resolve(identifier)

    def search(self, query: str, limit: int = 50) -> list[InstrumentSchema]:
        return [_to_schema(d) for d in security_master.search(query, limit=limit)]

    def peers_for(self, identifier: str, limit: int = 6) -> list[InstrumentSchema]:
        rec = security_master.resolve(identifier)
        if not rec:
            return self.list_all("IDX", limit=limit)
        sector = rec.get("sector") or "Broad Market"
        rows = [d for d in security_master.search("", limit=200) if d.get("sector") == sector and d["isin"] != rec["isin"]]
        if len(rows) < limit:
            rows.extend([d for d in security_master.search("", limit=limit) if d["isin"] != rec["isin"]])
        return [_to_schema(r) for r in rows[:limit]]


instrument_registry = InstrumentRegistry()
