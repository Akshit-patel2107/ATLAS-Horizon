from collections import defaultdict


def compute_portfolio_metrics(
    *,
    cash_inr: float,
    holdings: list[dict],
    live_prices: dict[str, float],
    benchmark_return_pct: float = 0.0,
) -> dict:
    """
    holdings: [{instrumentId, quantity, averagePrice, realisedPnl, sector}]
    Computes market value, unrealised/realised P&L, sector weights, Herfindahl concentration.
    """
    total_invested = 0.0
    total_market_val = 0.0
    total_unrealised = 0.0
    total_realised = 0.0
    sector_map: dict[str, float] = defaultdict(float)
    enriched = []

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
        "benchmarkReturnPct": round(benchmark_return_pct, 2),
        "excessReturnVsBenchmarkPct": round(portfolio_return_pct - benchmark_return_pct, 2),
        "concentrationHhi": round(hhi, 4),
        "concentrationLabel": "HIGH" if hhi > 0.25 else ("MODERATE" if hhi > 0.15 else "DIVERSIFIED"),
        "sectorExposure": sector_exposure,
        "holdings": enriched,
    }
