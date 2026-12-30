import math
from typing import Any, Literal, Optional
import numpy as np

from atlas_providers.base.registry import provider_registry
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry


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
        return val == target
    if op == "in" and isinstance(target, list):
        return val in target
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


async def run_radar_scan(condition_tree: Optional[dict[str, Any]] = None, provider_name: Optional[str] = None) -> list[dict]:
    provider = provider_registry.get(provider_name)
    nifty_candles = [c.payload for c in await provider.get_historical_data("NSE:IDX:NIFTY50", "1d")]
    equities = instrument_registry.list_all("EQ")

    default_tree = condition_tree or {
        "logic": "OR",
        "conditions": [
            {"field": "rsi14", "op": "gt", "value": 55},
            {"field": "relativeStrength20d", "op": "gt", "value": 1.0},
            {"field": "relativeVolume", "op": "gt", "value": 1.2},
        ],
    }

    hits: list[dict] = []
    for eq in equities:
        try:
            pts = await provider.get_historical_data(eq.instrument_id, "1d")
            if len(pts) < 25:
                continue
            candles = [p.payload for p in pts]
            ind = compute_all_indicators(candles, benchmark_candles=nifty_candles)
            last = candles[-1]
            prev = candles[-2]
            chg_pct = ((last.close - prev.close) / prev.close) * 100.0 if prev.close else 0.0
            gap_pct = ((last.open - prev.close) / prev.close) * 100.0 if prev.close else 0.0
            closes = np.array([c.close for c in candles], dtype=float)
            log_rets = np.diff(np.log(closes[-21:]))
            realised_vol = float(np.std(log_rets, ddof=1) * math.sqrt(252.0) * 100.0)
            high_20 = float(max(c.high for c in candles[-21:-1]))
            low_20 = float(min(c.low for c in candles[-21:-1]))
            ema20_val = ind["ema20"].latest
            ema50_val = ind["ema50"].latest
            rsi_val = ind["rsi14"].latest
            rel_vol = ind["volume"].latest["relativeVolume"] if ind["volume"].ready else None
            rs_val = ind["relativeStrength"].latest["outperformancePct"] if ind.get("relativeStrength") and ind["relativeStrength"].ready else None
            trend = "UPTREND" if (ema20_val and ema50_val and ema20_val > ema50_val and last.close > ema20_val) else ("DOWNTREND" if (ema20_val and last.close < ema20_val) else "SIDEWAYS")

            metrics = {
                "price": round(last.close, 2),
                "changePercent": round(chg_pct, 2),
                "volume": int(last.volume),
                "relativeVolume": rel_vol,
                "rsi14": round(float(rsi_val), 2) if rsi_val is not None else None,
                "ema20": round(float(ema20_val), 2) if ema20_val is not None else None,
                "ema50": round(float(ema50_val), 2) if ema50_val is not None else None,
                "gapPercent": round(gap_pct, 2),
                "breakout20d": last.close > high_20,
                "breakdown20d": last.close < low_20,
                "relativeStrength20d": round(float(rs_val), 2) if rs_val is not None else None,
                "volatility20d": round(realised_vol, 2),
                "sector": eq.sector,
                "trend": trend,
            }

            if evaluate_condition_tree(metrics, default_tree):
                evidence = []
                if metrics["rsi14"] is not None:
                    evidence.append(f"RSI(14) at {metrics['rsi14']}")
                if metrics["relativeStrength20d"] is not None:
                    evidence.append(f"20D RS vs NIFTY 50: {metrics['relativeStrength20d']:+.2f}%")
                if metrics["relativeVolume"] is not None:
                    evidence.append(f"Relative volume: {metrics['relativeVolume']:.2f}x 20D avg")
                if metrics["breakout20d"]:
                    evidence.append(f"Closed above 20D high ({high_20:.2f})")

                hits.append(
                    {
                        "instrumentId": eq.instrument_id,
                        "symbol": eq.symbol,
                        "name": eq.name,
                        "sector": eq.sector,
                        "lastPrice": metrics["price"],
                        "changePercent": metrics["changePercent"],
                        "whyDetected": "Matched quantitative screen conditions across momentum, relative strength, or volume expansion.",
                        "supportingEvidence": evidence or [f"Trend classified as {trend}"],
                        "metricValues": metrics,
                        "dataFreshness": pts[-1].freshness,
                        "dataType": pts[-1].dataType,
                        "potentialRisk": f"20D annualized volatility is {realised_vol:.1f}%; screening metrics describe historical structure, not guaranteed returns.",
                        "invalidationCondition": f"Close below EMA(20) ({metrics['ema20']}) or loss of relative strength.",
                        "timeframe": "1d",
                    }
                )
        except Exception:
            continue
    return hits
