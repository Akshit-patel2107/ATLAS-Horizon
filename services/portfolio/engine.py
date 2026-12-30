from collections import defaultdict
from datetime import datetime, timezone
from typing import Optional


def compute_xirr(cashflows: list[tuple[datetime, float]]) -> Optional[float]:
    """
    Compute annualised XIRR (as percentage, e.g. 14.25 for +14.25%) using Newton-Raphson.
    Requires at least one negative (outflow) and one positive (inflow/terminal value) cashflow
    spanning different timestamps. Returns None when mathematically undefined or non-convergent.
    """
    if len(cashflows) < 2:
        return None
    amounts = [cf[1] for cf in cashflows]
    if not (any(a < 0 for a in amounts) and any(a > 0 for a in amounts)):
        return None
    t0 = min(cf[0] for cf in cashflows)
    days = [((cf[0] - t0).total_seconds() / 86400.0) / 365.0 for cf in cashflows]
    if max(days) <= 0:
        return None

    rate = 0.12
    for _ in range(80):
        f_val = 0.0
        df_val = 0.0
        for t, a in zip(days, amounts):
            base = 1.0 + rate
            if base <= 0:
                rate = -0.95
                base = 0.05
            disc = base ** t
            f_val += a / disc
            if t != 0:
                df_val -= (t * a) / (disc * base)
        if abs(f_val) < 1e-7:
            return round(rate * 100.0, 2)
        if abs(df_val) < 1e-12:
            break
        next_rate = rate - (f_val / df_val)
        if next_rate <= -0.99:
            next_rate = -0.99
        elif next_rate > 50.0:
            next_rate = 50.0
        if abs(next_rate - rate) < 1e-7:
            return round(next_rate * 100.0, 2)
        rate = next_rate
    return None


def compute_portfolio_metrics(
    *,
    cash_inr: float,
    holdings: list[dict],
    live_prices: dict[str, float],
    benchmark_return_pct: float = 0.0,
) -> dict:
    """
    holdings: [{instrumentId, quantity, averagePrice, realisedPnl, sector, createdAt?}]
    Computes market value, unrealised/realised P&L, sector weights, Herfindahl concentration, and XIRR.
    """
    total_invested = 0.0
    total_market_val = 0.0
    total_unrealised = 0.0
    total_realised = 0.0
    sector_map: dict[str, float] = defaultdict(float)
    enriched = []
    cashflows: list[tuple[datetime, float]] = []
    now = datetime.now(timezone.utc)

    for h in holdings:
        qty = float(h["quantity"])
        avg = float(h["averagePrice"])
        iid = h["instrumentId"]
        ltp = float(live_prices.get(iid, avg))
        cost = qty * avg
        mkt = qty * ltp
        unrl = mkt - cost
        rl = float(h.get("realisedPnl", 0.0))
        total_invested += cost
        total_market_val += mkt
        total_unrealised += unrl
        total_realised += rl
        sec = h.get("sector") or "Unclassified"
        sector_map[sec] += mkt
        created_raw = h.get("createdAt")
        if created_raw:
            try:
                dt = datetime.fromisoformat(str(created_raw).replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                cashflows.append((dt, -cost))
            except ValueError:
                pass
        enriched.append(
            {
                **h,
                "lastPrice": round(ltp, 2),
                "investedValue": round(cost, 2),
                "marketValue": round(mkt, 2),
                "unrealisedPnl": round(unrl, 2),
                "unrealisedPnlPct": round((unrl / cost) * 100.0, 2) if cost > 0 else 0.0,
            }
        )

    if cashflows and total_market_val > 0:
        cashflows.append((now, total_market_val + total_realised))
    xirr_pct = compute_xirr(cashflows)

    total_equity = total_market_val + cash_inr
    weights = [(e["marketValue"] / total_market_val) for e in enriched if total_market_val > 0]
    hhi = sum(w * w for w in weights)
    for e in enriched:
        e["weightPct"] = round((e["marketValue"] / total_market_val) * 100.0, 2) if total_market_val > 0 else 0.0

    sector_exposure = [
        {
            "sector": sec,
            "marketValue": round(val, 2),
            "weightPct": round((val / total_market_val) * 100.0, 2) if total_market_val > 0 else 0.0,
        }
        for sec, val in sorted(sector_map.items(), key=lambda x: x[1], reverse=True)
    ]

    portfolio_return_pct = ((total_market_val - total_invested) / total_invested) * 100.0 if total_invested > 0 else 0.0

    return {
        "cashInr": round(cash_inr, 2),
        "investedValue": round(total_invested, 2),
        "marketValue": round(total_market_val, 2),
        "totalEquityInr": round(total_equity, 2),
        "unrealisedPnl": round(total_unrealised, 2),
        "realisedPnl": round(total_realised, 2),
        "portfolioReturnPct": round(portfolio_return_pct, 2),
        "xirrPct": xirr_pct,
        "benchmarkReturnPct": round(benchmark_return_pct, 2),
        "excessReturnVsBenchmarkPct": round(portfolio_return_pct - benchmark_return_pct, 2),
        "concentrationHhi": round(hhi, 4),
        "concentrationLabel": "HIGH" if hhi > 0.25 else ("MODERATE" if hhi > 0.15 else "DIVERSIFIED"),
        "sectorExposure": sector_exposure,
        "holdings": enriched,
    }
