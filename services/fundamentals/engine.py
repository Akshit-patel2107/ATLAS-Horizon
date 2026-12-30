from typing import Literal, Optional
from pydantic import BaseModel


class FinancialStatementInput(BaseModel):
    instrumentId: str
    basis: Literal["STANDALONE", "CONSOLIDATED"]
    period: str
    currency: str = "INR"
    source: str
    publishedDate: str
    revenueCr: float
    operatingProfitCr: float
    netProfitCr: float
    ebitdaCr: float
    interestExpenseCr: float
    totalDebtCr: float
    equityCr: float
    capitalEmployedCr: float
    operatingCashFlowCr: float
    capexCr: float
    currentAssetsCr: float
    currentLiabilitiesCr: float
    sharesCrores: float
    marketPrice: float
    dividendPerShare: float = 0.0


def compute_company_ratios(stmt: FinancialStatementInput) -> dict:
    """
    Deterministic fundamental ratio computation.
    Strictly preserves STANDALONE vs CONSOLIDATED separation and source metadata.
    """
    fcf = stmt.operatingCashFlowCr - stmt.capexCr
    working_cap = stmt.currentAssetsCr - stmt.currentLiabilitiesCr
    eps = stmt.netProfitCr / stmt.sharesCrores if stmt.sharesCrores > 0 else 0.0
    mcap_cr = stmt.marketPrice * stmt.sharesCrores
    pe = stmt.marketPrice / eps if eps > 0 else None
    bvps = stmt.equityCr / stmt.sharesCrores if stmt.sharesCrores > 0 else 0.0
    pb = stmt.marketPrice / bvps if bvps > 0 else None
    ev_cr = mcap_cr + stmt.totalDebtCr
    ev_ebitda = ev_cr / stmt.ebitdaCr if stmt.ebitdaCr > 0 else None
    op_margin = (stmt.operatingProfitCr / stmt.revenueCr) * 100.0 if stmt.revenueCr > 0 else 0.0
    net_margin = (stmt.netProfitCr / stmt.revenueCr) * 100.0 if stmt.revenueCr > 0 else 0.0
    roe = (stmt.netProfitCr / stmt.equityCr) * 100.0 if stmt.equityCr > 0 else 0.0
    roce = (stmt.operatingProfitCr / stmt.capitalEmployedCr) * 100.0 if stmt.capitalEmployedCr > 0 else 0.0
    de = stmt.totalDebtCr / stmt.equityCr if stmt.equityCr > 0 else None
    icr = stmt.operatingProfitCr / stmt.interestExpenseCr if stmt.interestExpenseCr > 0 else None
    div_yield = (stmt.dividendPerShare / stmt.marketPrice) * 100.0 if stmt.marketPrice > 0 else 0.0

    return {
        "instrumentId": stmt.instrumentId,
        "basis": stmt.basis,
        "period": stmt.period,
        "currency": stmt.currency,
        "source": stmt.source,
        "publishedDate": stmt.publishedDate,
        "statement": stmt.model_dump(),
        "ratios": {
            "eps": round(eps, 2),
            "operatingMarginPct": round(op_margin, 2),
            "netMarginPct": round(net_margin, 2),
            "roePct": round(roe, 2),
            "rocePct": round(roce, 2),
            "debtToEquity": round(de, 2) if de is not None else None,
            "interestCoverage": round(icr, 2) if icr is not None else None,
            "freeCashFlowCr": round(fcf, 2),
            "workingCapitalCr": round(working_cap, 2),
            "peRatio": round(pe, 2) if pe is not None else None,
            "pbRatio": round(pb, 2) if pb is not None else None,
            "evToEbitda": round(ev_ebitda, 2) if ev_ebitda is not None else None,
            "dividendYieldPct": round(div_yield, 2),
        },
    }


def get_company_fundamentals_status(instrument_id: str) -> dict:
    """
    Honesty rule (Section 5.15 & Honesty Preamble):
    Do not fabricate corporate quarterly/annual filings. Return explicit UNAVAILABLE
    unless imported by user CSV/API or licensed filing provider.
    """
    return {
        "instrumentId": instrument_id,
        "status": "UNAVAILABLE",
        "dataType": "HISTORICAL",
        "message": (
            f"Automated corporate financial statements for {instrument_id} are unavailable without a licensed "
            "fundamental filings feed or user-imported filing JSON/CSV. ATLAS will not fabricate earnings numbers."
        ),
        "canImport": True,
    }
