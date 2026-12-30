from typing import Any, Optional
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


def _eval_leaf(metrics: dict[str, Any], cond: dict[str, Any]) -> bool:
    field = cond["field"]
    op = cond["op"]
    target = cond["value"]
    val = metrics.get(field)
    if val is None:
        return False
    if op == "gt":
        return float(val) > float(target)
    if op == "gte":
        return float(val) >= float(target)
    if op == "lt":
        return float(val) < float(target)
    if op == "lte":
        return float(val) <= float(target)
    if op == "eq":
        return str(val).upper() == str(target).upper()
    return False


def evaluate_condition_tree(metrics: dict[str, Any], node: dict[str, Any]) -> bool:
    if "logic" in node and "conditions" in node:
        logic = node["logic"].upper()
        children = node["conditions"]
        if not children:
            return True
        if logic == "AND":
            return all(evaluate_condition_tree(metrics, c) for c in children)
        if logic == "OR":
            return any(evaluate_condition_tree(metrics, c) for c in children)
        raise ValueError(f"Unsupported logic operator: {logic}")
    return _eval_leaf(metrics, node)


async def run_radar_scan(condition_tree: Optional[dict[str, Any]] = None, provider_name: Optional[str] = None, limit: int = 50) -> list[dict]:
    """
    Opportunity Radar scanning real NSE Cash EOD Bhavcopy universe in DuckDB
    across price, % change, volume, turnover, delivery %, and window relative strength.
    """
    con = bhavcopy_pipeline._connect()
    try:
        bhavcopy_pipeline.ensure_schema(con)
        latest_row = con.execute("SELECT MAX(trade_date) FROM daily_bars WHERE exchange = 'NSE'").fetchone()
        latest_dt = latest_row[0] if latest_row and latest_row[0] else None
        if not latest_dt:
            return []

        nifty_hist = con.execute("SELECT close FROM index_bars WHERE index_name = 'Nifty 50' ORDER BY trade_date ASC").fetchall()
        nifty_ret = ((float(nifty_hist[-1][0]) / float(nifty_hist[0][0])) - 1.0) * 100.0 if len(nifty_hist) >= 2 else 0.0

        rows = con.execute(
            """
            WITH stats AS (
                SELECT isin, AVG(volume) AS avg_vol, MAX(high) AS win_high, MIN(low) AS win_low,
                       FIRST(close ORDER BY trade_date ASC) AS first_close,
                       COUNT(*) AS bar_count
                FROM daily_bars WHERE exchange = 'NSE' GROUP BY isin
            )
            SELECT d.isin, sm.nse_symbol, sm.name, sm.sector, sm.segment,
                   d.close, d.prev_close, d.open, d.high, d.low, d.volume,
                   d.turnover_inr, d.deliv_pct, s.avg_vol, s.win_high, s.win_low, s.first_close, s.bar_count
            FROM daily_bars d
            JOIN security_master sm ON d.isin = sm.isin
            JOIN stats s ON d.isin = s.isin
            WHERE d.exchange = 'NSE' AND d.trade_date = ? AND d.turnover_inr >= 5000000
            ORDER BY d.turnover_inr DESC
            LIMIT 600
            """,
            [latest_dt],
        ).fetchall()

        default_tree = condition_tree or {
            "logic": "AND",
            "conditions": [
                {"field": "changePercent", "op": "gte", "value": 1.0},
                {"field": "deliveryPct", "op": "gte", "value": 40.0},
            ],
        }

        hits: list[dict] = []
        for r in rows:
            isin, sym, name, sector, segment, close, prev, op, hi, lo, vol, turn_inr, deliv_pct, avg_vol, win_hi, win_lo, first_cl, bar_cnt = r
            chg_pct = ((close - prev) / prev) * 100.0 if prev and prev > 0 else 0.0
            gap_pct = ((op - prev) / prev) * 100.0 if prev and prev > 0 else 0.0
            rel_vol = (vol / avg_vol) if avg_vol and avg_vol > 0 else 1.0
            win_ret = ((close / first_cl) - 1.0) * 100.0 if first_cl and first_cl > 0 else chg_pct
            rs = win_ret - nifty_ret
            rng_pct = ((hi - lo) / close) * 100.0 if close > 0 else 0.0

            metrics = {
                "price": round(float(close), 2),
                "changePercent": round(chg_pct, 2),
                "volume": int(vol),
                "relativeVolume": round(rel_vol, 2),
                "turnoverCr": round(float(turn_inr) / 1e7, 2),
                "deliveryPct": round(float(deliv_pct or 0.0), 2),
                "gapPercent": round(gap_pct, 2),
                "relativeStrength": round(rs, 2),
                "rangeVolatilityPct": round(rng_pct, 2),
                "segment": segment,
                "sector": sector,
                "nearWindowHigh": close >= win_hi * 0.985,
            }

            if evaluate_condition_tree(metrics, default_tree):
                evidence = [
                    f"Close {close:.2f} ({chg_pct:+.2f}%) on {latest_dt}",
                    f"Turnover ₹{metrics['turnoverCr']:.2f} Cr · Delivery {metrics['deliveryPct']:.1f}%",
                    f"Rel Volume {metrics['relativeVolume']:.2f}x · Rel Strength vs NIFTY {rs:+.2f}%",
                ]
                hits.append(
                    {
                        "instrumentId": isin,
                        "isin": isin,
                        "symbol": sym or isin,
                        "name": name,
                        "sector": sector,
                        "segment": segment,
                        "lastPrice": metrics["price"],
                        "changePercent": metrics["changePercent"],
                        "whyDetected": "Matched quantitative screen over official NSE Cash EOD Bhavcopy.",
                        "supportingEvidence": evidence,
                        "metricValues": metrics,
                        "dataFreshness": "FRESH",
                        "dataType": "EOD",
                        "detectedAt": f"{latest_dt}T15:30:00+05:30",
                        "source": f"NSE UDiFF CM & Delivery Bhavcopy ({latest_dt})",
                        "potentialRisk": f"Intraday high-low range is {rng_pct:.2f}%; EOD screen is descriptive only, never a trade guarantee.",
                        "invalidationCondition": f"Close below session low ₹{lo:.2f} or turnover/delivery contraction.",
                        "timeframe": "1d",
                    }
                )
                if len(hits) >= limit:
                    break
        return hits
    finally:
        con.close()
