from dataclasses import dataclass
from typing import Optional
from atlas_api.schemas import InstrumentSchema, InstrumentType


@dataclass(frozen=True)
class InstrumentRecord:
    instrument_id: str
    exchange: str
    symbol: str
    trading_symbol: str
    name: str
    instrument_type: InstrumentType
    sector: Optional[str]
    lot_size: int
    tick_size: float
    csv_slug: str
    yahoo_symbol: str
    bse_code: Optional[str] = None
    currency: str = "INR"
    status: str = "ACTIVE"

    def to_schema(self) -> InstrumentSchema:
        return InstrumentSchema(
            instrumentId=self.instrument_id,
            exchange=self.exchange,
            symbol=self.symbol,
            tradingSymbol=self.trading_symbol,
            name=self.name,
            instrumentType=self.instrument_type,
            sector=self.sector,
            lotSize=self.lot_size,
            tickSize=self.tick_size,
            currency=self.currency,
            status=self.status,
        )


_MASTER: tuple[InstrumentRecord, ...] = (
    InstrumentRecord("NSE:IDX:NIFTY50", "NSE", "NIFTY50", "NIFTY 50", "NIFTY 50 Index", "IDX", "Broad Market", 75, 0.05, "NIFTY50", "^NSEI"),
    InstrumentRecord("BSE:IDX:SENSEX", "BSE", "SENSEX", "SENSEX", "BSE SENSEX 30", "IDX", "Broad Market", 20, 0.05, "SENSEX", "^BSESN", "1"),
    InstrumentRecord("NSE:IDX:NIFTYBANK", "NSE", "NIFTYBANK", "NIFTY BANK", "NIFTY Bank Index", "IDX", "Banking", 30, 0.05, "NIFTY_BANK", "^NSEBANK"),
    InstrumentRecord("NSE:IDX:NIFTYFIN", "NSE", "NIFTYFIN", "FINNIFTY", "NIFTY Financial Services", "IDX", "Financial Services", 65, 0.05, "NIFTY_FIN_SERVICE", "NIFTY_FIN_SERVICE.NS"),
    InstrumentRecord("NSE:IDX:NIFTYMID150", "NSE", "NIFTYMID150", "NIFTY MIDCAP 150", "NIFTY Midcap 150", "IDX", "Broad Market", 1, 0.05, "NIFTY_MIDCAP_150", "NIFTYMIDCAP150.NS"),
    InstrumentRecord("NSE:IDX:NIFTY100", "NSE", "NIFTY100", "NIFTY 100", "NIFTY 100 Index", "IDX", "Broad Market", 1, 0.05, "NIFTY_100", "^CNX100"),
    InstrumentRecord("NSE:IDX:NIFTYIT", "NSE", "NIFTYIT", "NIFTY IT", "NIFTY IT Index", "IDX", "Information Technology", 1, 0.05, "NIFTY_IT", "^CNXIT"),
    InstrumentRecord("NSE:IDX:NIFTYAUTO", "NSE", "NIFTYAUTO", "NIFTY AUTO", "NIFTY Auto Index", "IDX", "Automobile", 1, 0.05, "NIFTY_AUTO", "^CNXAUTO"),
    InstrumentRecord("NSE:IDX:NIFTYPHARMA", "NSE", "NIFTYPHARMA", "NIFTY PHARMA", "NIFTY Pharma Index", "IDX", "Healthcare", 1, 0.05, "NIFTY_PHARMA", "^CNXPHARMA"),
    InstrumentRecord("NSE:IDX:NIFTYFMCG", "NSE", "NIFTYFMCG", "NIFTY FMCG", "NIFTY FMCG Index", "IDX", "Consumer Staples", 1, 0.05, "NIFTY_FMCG", "^CNXFMCG"),
    InstrumentRecord("NSE:IDX:NIFTYMETAL", "NSE", "NIFTYMETAL", "NIFTY METAL", "NIFTY Metal Index", "IDX", "Metals & Mining", 1, 0.05, "NIFTY_METAL", "^CNXMETAL"),
    InstrumentRecord("NSE:IDX:NIFTYENERGY", "NSE", "NIFTYENERGY", "NIFTY ENERGY", "NIFTY Energy Index", "IDX", "Energy", 1, 0.05, "NIFTY_ENERGY", "^CNXENERGY"),
    InstrumentRecord("NSE:IDX:NIFTYREALTY", "NSE", "NIFTYREALTY", "NIFTY REALTY", "NIFTY Realty Index", "IDX", "Real Estate", 1, 0.05, "NIFTY_REALTY", "^CNXREALTY"),
    InstrumentRecord("NSE:IDX:NIFTYINFRA", "NSE", "NIFTYINFRA", "NIFTY INFRA", "NIFTY Infrastructure Index", "IDX", "Infrastructure", 1, 0.05, "NIFTY_INFRA", "^CNXINFRA"),
    InstrumentRecord("NSE:IDX:NIFTYPSUBANK", "NSE", "NIFTYPSUBANK", "NIFTY PSU BANK", "NIFTY PSU Bank Index", "IDX", "Banking", 1, 0.05, "NIFTY_PSU_BANK", "^CNXPSUBANK"),
    InstrumentRecord("NSE:IDX:NIFTYCONSUM", "NSE", "NIFTYCONSUM", "NIFTY CONSUMPTION", "NIFTY India Consumption", "IDX", "Consumer", 1, 0.05, "NIFTY_CONSUMPTION", "^CNXCONSUM"),
    InstrumentRecord("NSE:IDX:NIFTYPSE", "NSE", "NIFTYPSE", "NIFTY PSE", "NIFTY PSE Index", "IDX", "Public Sector", 1, 0.05, "NIFTY_PSE", "^CNXPSE"),
    InstrumentRecord("NSE:IDX:INDIAVIX", "NSE", "INDIAVIX", "INDIA VIX", "India Volatility Index", "IDX", "Volatility", 1, 0.0025, "INDIA_VIX", "^INDIAVIX"),
    # Equities (NIFTY 50 constituents)
    InstrumentRecord("NSE:EQ:RELIANCE", "NSE", "RELIANCE", "RELIANCE-EQ", "Reliance Industries Ltd", "EQ", "Energy", 250, 0.05, "RELIANCE", "RELIANCE.NS", "500325"),
    InstrumentRecord("NSE:EQ:TCS", "NSE", "TCS", "TCS-EQ", "Tata Consultancy Services Ltd", "EQ", "Information Technology", 175, 0.05, "TCS", "TCS.NS", "532540"),
    InstrumentRecord("NSE:EQ:HDFCBANK", "NSE", "HDFCBANK", "HDFCBANK-EQ", "HDFC Bank Ltd", "EQ", "Banking", 550, 0.05, "HDFCBANK", "HDFCBANK.NS", "500180"),
    InstrumentRecord("NSE:EQ:INFY", "NSE", "INFY", "INFY-EQ", "Infosys Ltd", "EQ", "Information Technology", 400, 0.05, "INFY", "INFY.NS", "500209"),
    InstrumentRecord("NSE:EQ:ICICIBANK", "NSE", "ICICIBANK", "ICICIBANK-EQ", "ICICI Bank Ltd", "EQ", "Banking", 700, 0.05, "ICICIBANK", "ICICIBANK.NS", "532174"),
    InstrumentRecord("NSE:EQ:SBIN", "NSE", "SBIN", "SBIN-EQ", "State Bank of India", "EQ", "Banking", 750, 0.05, "SBIN", "SBIN.NS", "500112"),
    InstrumentRecord("NSE:EQ:BHARTIARTL", "NSE", "BHARTIARTL", "BHARTIARTL-EQ", "Bharti Airtel Ltd", "EQ", "Telecom", 475, 0.05, "BHARTIARTL", "BHARTIARTL.NS", "532454"),
    InstrumentRecord("NSE:EQ:ITC", "NSE", "ITC", "ITC-EQ", "ITC Ltd", "EQ", "Consumer Staples", 1600, 0.05, "ITC", "ITC.NS", "500875"),
    InstrumentRecord("NSE:EQ:LT", "NSE", "LT", "LT-EQ", "Larsen & Toubro Ltd", "EQ", "Infrastructure", 150, 0.05, "LT", "LT.NS", "500510"),
    InstrumentRecord("NSE:EQ:AXISBANK", "NSE", "AXISBANK", "AXISBANK-EQ", "Axis Bank Ltd", "EQ", "Banking", 625, 0.05, "AXISBANK", "AXISBANK.NS", "532215"),
    InstrumentRecord("NSE:EQ:KOTAKBANK", "NSE", "KOTAKBANK", "KOTAKBANK-EQ", "Kotak Mahindra Bank Ltd", "EQ", "Banking", 400, 0.05, "KOTAKBANK", "KOTAKBANK.NS", "500247"),
    InstrumentRecord("NSE:EQ:HINDUNILVR", "NSE", "HINDUNILVR", "HINDUNILVR-EQ", "Hindustan Unilever Ltd", "EQ", "Consumer Staples", 300, 0.05, "HINDUNILVR", "HINDUNILVR.NS", "500696"),
    InstrumentRecord("NSE:EQ:BAJFINANCE", "NSE", "BAJFINANCE", "BAJFINANCE-EQ", "Bajaj Finance Ltd", "EQ", "Financial Services", 125, 0.05, "BAJFINANCE", "BAJFINANCE.NS", "500034"),
    InstrumentRecord("NSE:EQ:MARUTI", "NSE", "MARUTI", "MARUTI-EQ", "Maruti Suzuki India Ltd", "EQ", "Automobile", 50, 0.05, "MARUTI", "MARUTI.NS", "532500"),
    InstrumentRecord("NSE:EQ:SUNPHARMA", "NSE", "SUNPHARMA", "SUNPHARMA-EQ", "Sun Pharmaceutical Industries Ltd", "EQ", "Healthcare", 350, 0.05, "SUNPHARMA", "SUNPHARMA.NS", "524715"),
    InstrumentRecord("NSE:EQ:TATASTEEL", "NSE", "TATASTEEL", "TATASTEEL-EQ", "Tata Steel Ltd", "EQ", "Metals & Mining", 5500, 0.01, "TATASTEEL", "TATASTEEL.NS", "500470"),
    InstrumentRecord("NSE:EQ:NTPC", "NSE", "NTPC", "NTPC-EQ", "NTPC Ltd", "EQ", "Energy", 1500, 0.05, "NTPC", "NTPC.NS", "532555"),
    InstrumentRecord("NSE:EQ:ONGC", "NSE", "ONGC", "ONGC-EQ", "Oil & Natural Gas Corporation Ltd", "EQ", "Energy", 2250, 0.05, "ONGC", "ONGC.NS", "500312"),
    InstrumentRecord("NSE:EQ:WIPRO", "NSE", "WIPRO", "WIPRO-EQ", "Wipro Ltd", "EQ", "Information Technology", 1500, 0.05, "WIPRO", "WIPRO.NS", "507685"),
    InstrumentRecord("NSE:EQ:ADANIPORTS", "NSE", "ADANIPORTS", "ADANIPORTS-EQ", "Adani Ports and SEZ Ltd", "EQ", "Infrastructure", 400, 0.05, "ADANIPORTS", "ADANIPORTS.NS", "532921"),
    # Global Macro Context
    InstrumentRecord("GLOBAL:IDX:SP500", "GLOBAL", "SP500", "S&P 500", "S&P 500 Index", "MACRO", "Global Equities", 1, 0.01, "SP500", "^GSPC", currency="USD"),
    InstrumentRecord("GLOBAL:IDX:NASDAQ", "GLOBAL", "NASDAQ", "NASDAQ", "NASDAQ Composite", "MACRO", "Global Equities", 1, 0.01, "NASDAQ", "^IXIC", currency="USD"),
    InstrumentRecord("GLOBAL:CMDT:GOLD", "GLOBAL", "GOLD", "GOLD FUT", "Gold COMEX Futures", "MACRO", "Commodities", 1, 0.1, "GOLD_FUT", "GC=F", currency="USD"),
    InstrumentRecord("GLOBAL:CMDT:CRUDE", "GLOBAL", "CRUDE", "CRUDE WTI", "WTI Crude Oil Futures", "MACRO", "Commodities", 1, 0.01, "CRUDE_WTI", "CL=F", currency="USD"),
    InstrumentRecord("GLOBAL:FX:USDINR", "GLOBAL", "USDINR", "USD/INR", "US Dollar / Indian Rupee", "MACRO", "Currency", 1, 0.0025, "USDINR", "INR=X", currency="INR"),
)

_BY_ID = {rec.instrument_id: rec for rec in _MASTER}
_BY_SYMBOL = {rec.symbol.upper(): rec for rec in _MASTER}
_ALIASES = {
    "NIFTY": "NSE:IDX:NIFTY50",
    "NIFTY 50": "NSE:IDX:NIFTY50",
    "^NSEI": "NSE:IDX:NIFTY50",
    "BANKNIFTY": "NSE:IDX:NIFTYBANK",
    "FINNIFTY": "NSE:IDX:NIFTYFIN",
    "VIX": "NSE:IDX:INDIAVIX",
    "RELIANCE.NS": "NSE:EQ:RELIANCE",
    "TCS.NS": "NSE:EQ:TCS",
}


class InstrumentRegistry:
    def list_all(self, instrument_type: Optional[InstrumentType] = None) -> list[InstrumentRecord]:
        if instrument_type:
            return [r for r in _MASTER if r.instrument_type == instrument_type]
        return list(_MASTER)

    def get(self, identifier: str) -> Optional[InstrumentRecord]:
        key = identifier.strip()
        if key in _BY_ID:
            return _BY_ID[key]
        upper = key.upper()
        if upper in _BY_SYMBOL:
            return _BY_SYMBOL[upper]
        if upper in _ALIASES:
            return _BY_ID[_ALIASES[upper]]
        return None

    def search(self, query: str) -> list[InstrumentRecord]:
        q = query.strip().upper()
        if not q:
            return list(_MASTER)
        exact = self.get(q)
        results = [r for r in _MASTER if q in r.symbol.upper() or q in r.name.upper() or q in r.instrument_id.upper() or (r.sector and q in r.sector.upper())]
        if exact and exact not in results:
            results.insert(0, exact)
        return results

    def peers_for(self, instrument_id: str, limit: int = 8) -> list[InstrumentRecord]:
        rec = self.get(instrument_id)
        if not rec:
            return [r for r in _MASTER if r.instrument_type == "IDX"][:limit]
        same_sector = [r for r in _MASTER if r.instrument_id != rec.instrument_id and r.sector == rec.sector]
        if len(same_sector) < limit:
            extras = [r for r in _MASTER if r.instrument_id != rec.instrument_id and r not in same_sector and r.instrument_type in ("IDX", "EQ")]
            same_sector.extend(extras[: limit - len(same_sector)])
        return same_sector[:limit]


instrument_registry = InstrumentRegistry()
