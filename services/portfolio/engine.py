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

    stress_scenarios = [
        {"name": "Nifty −10% Correction", "shockPct": -10.0, "impactInr": round(-0.10 * total_market_val, 2)},
        {"name": "Nifty −20% Bear Drawdown", "shockPct": -20.0, "impactInr": round(-0.20 * total_market_val, 2)},
        {"name": "Top Sector −15% Shock", "shockPct": -15.0, "impactInr": round(-0.15 * (sector_exposure[0]["marketValue"] if sector_exposure else 0.0), 2)},
    ]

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
        "stressScenarios": stress_scenarios,
        "holdings": enriched,
    }


def compute_before_entry_risk(
    *,
    capital_inr: float,
    risk_pct: float,
    entry_price: float,
    stop_loss_price: float,
    target_price: Optional[float] = None,
    segment: str = "EQUITY_DELIVERY",
) -> dict:
    """
    Risk Before Entry (Section 2.7):
    Computes exact shares, rupee risk, statutory transaction charges, capital concentration %,
    and reward/risk ratio from user-entered numbers only (Zero live exchange dependency).
    """
    risk_per_share = abs(entry_price - stop_loss_price)
    if risk_per_share <= 0:
        raise ValueError("Entry price and stop-loss price must differ.")
    max_risk_inr = capital_inr * (risk_pct / 100.0)
    qty = max(1, int(max_risk_inr // risk_per_share))
    gross_value = qty * entry_price
    concentration_pct = (gross_value / capital_inr) * 100.0
    # Approximate Indian statutory cost (Delivery ~24 bps round-trip; Intraday ~6 bps round-trip)
    bps = 24.0 if segment == "EQUITY_DELIVERY" else 6.0
    est_costs = round(gross_value * (bps / 10_000.0), 2)
    actual_risk_inr = round(qty * risk_per_share + est_costs, 2)
    rr_ratio = None
    if target_price is not None and target_price > 0:
        reward = abs(target_price - entry_price)
        rr_ratio = round(reward / risk_per_share, 2)
    return {
        "recommendedQuantity": qty,
        "grossPositionInr": round(gross_value, 2),
        "concentrationPct": round(concentration_pct, 2),
        "rupeesAtRiskInr": actual_risk_inr,
        "estimatedStatutoryCostsInr": est_costs,
        "riskPerShareInr": round(risk_per_share, 2),
        "rewardToRiskRatio": rr_ratio,
        "concentrationWarning": "HIGH CONCENTRATION (>25% capital in single position)" if concentration_pct > 25.0 else None,
    }


def compute_trading_mirror(trades: list[dict]) -> dict:
    """
    Trading Mirror (Section 2.6 & Section 6 Journal):
    Summarizes closed and open trades by setup, weekday, holding period, and mistake tags.
    """
    by_setup: dict[str, dict] = defaultdict(lambda: {"trades": 0, "wins": 0, "pnl": 0.0})
    by_weekday: dict[str, dict] = defaultdict(lambda: {"trades": 0, "wins": 0, "pnl": 0.0})
    by_holding: dict[str, dict] = defaultdict(lambda: {"trades": 0, "wins": 0, "pnl": 0.0})
    mistakes: dict[str, dict] = defaultdict(lambda: {"count": 0, "pnl": 0.0})

    closed = [t for t in trades if float(t.get("exitPrice") or 0) > 0]
    total_pnl = 0.0
    wins = 0
    for t in closed:
        pnl = float(t.get("pnlInr") or 0.0)
        total_pnl += pnl
        w = 1 if pnl > 0 else 0
        wins += w
        setup = t.get("setupTag") or "Unlabelled"
        by_setup[setup]["trades"] += 1
        by_setup[setup]["wins"] += w
        by_setup[setup]["pnl"] = round(by_setup[setup]["pnl"] + pnl, 2)

        wk = t.get("weekday") or "Unknown"
        by_weekday[wk]["trades"] += 1
        by_weekday[wk]["wins"] += w
        by_weekday[wk]["pnl"] = round(by_weekday[wk]["pnl"] + pnl, 2)

        hd = int(t.get("holdingDays") or 0)
        bucket = "Intraday (0d)" if hd == 0 else ("Swing (1-5d)" if hd <= 5 else "Positional (>5d)")
        by_holding[bucket]["trades"] += 1
        by_holding[bucket]["wins"] += w
        by_holding[bucket]["pnl"] = round(by_holding[bucket]["pnl"] + pnl, 2)

        for m in t.get("mistakeTags") or []:
            mistakes[m]["count"] += 1
            mistakes[m]["pnl"] = round(mistakes[m]["pnl"] + pnl, 2)

    return {
        "totalTrades": len(trades),
        "closedTrades": len(closed),
        "winRatePct": round((wins / len(closed)) * 100.0, 2) if closed else None,
        "totalRealisedPnlInr": round(total_pnl, 2),
        "bySetup": [{"setup": k, **v} for k, v in by_setup.items()],
        "byWeekday": [{"weekday": k, **v} for k, v in by_weekday.items()],
        "byHoldingPeriod": [{"bucket": k, **v} for k, v in by_holding.items()],
        "repeatedMistakes": [{"mistake": k, **v} for k, v in sorted(mistakes.items(), key=lambda x: x[1]["count"], reverse=True)],
    }
