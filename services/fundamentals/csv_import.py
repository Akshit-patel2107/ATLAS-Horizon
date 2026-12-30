import csv
import io

from atlas_services.fundamentals.engine import FinancialStatementInput, compute_company_ratios


def parse_fundamentals_csv(text: str, *, filename: str = "uploaded_fundamentals.csv") -> dict:
    """
    Parses a bounded user-imported corporate fundamentals CSV.
    Strictly preserves STANDALONE vs CONSOLIDATED separation per row.
    """
    reader = csv.DictReader(io.StringIO(text))
    records = []
    for row in reader:
        basis = row["basis"].strip().upper()
        if basis not in ("STANDALONE", "CONSOLIDATED"):
            raise ValueError(f"Invalid accounting basis '{basis}'; must be STANDALONE or CONSOLIDATED")
        stmt = FinancialStatementInput(
            instrumentId=row["instrument_id"].strip(),
            basis=basis,  # type: ignore[arg-type]
            period=row["period"].strip(),
            currency=(row.get("currency") or "INR").strip(),
            source=row.get("source") or f"User CSV Import ({filename})",
            publishedDate=row.get("published_date") or "Unknown",
            revenueCr=float(row["revenue_cr"]),
            operatingProfitCr=float(row["operating_profit_cr"]),
            netProfitCr=float(row["net_profit_cr"]),
            ebitdaCr=float(row["ebitda_cr"]),
            interestExpenseCr=float(row["interest_expense_cr"]),
            totalDebtCr=float(row["total_debt_cr"]),
            equityCr=float(row["equity_cr"]),
            capitalEmployedCr=float(row["capital_employed_cr"]),
            operatingCashFlowCr=float(row["operating_cash_flow_cr"]),
            capexCr=float(row["capex_cr"]),
            currentAssetsCr=float(row["current_assets_cr"]),
            currentLiabilitiesCr=float(row["current_liabilities_cr"]),
            sharesCrores=float(row["shares_crores"]),
            marketPrice=float(row["market_price"]),
            dividendPerShare=float(row.get("dividend_per_share") or 0.0),
        )
        records.append(compute_company_ratios(stmt))

    if not records:
        raise ValueError("No valid fundamental statement rows found in CSV")

    return {
        "count": len(records),
        "dataType": "HISTORICAL",
        "source": records[0]["source"],
        "records": records,
    }
