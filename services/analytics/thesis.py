from datetime import datetime, timezone
from typing import Any, Optional

from atlas_api.core.config import get_settings
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


def evaluate_thesis_conditions(
    *,
    instrument_id: str,
    conditions: list[dict[str, Any]],
    latest_metrics: Optional[dict[str, float]] = None,
) -> dict:
    """
    Flagship Thesis Tracker evaluator (Public Mode safe):
    Each condition has { field, op ("lt"|"lte"|"gt"|"gte"), threshold, kind ("fundamental"|"price"), label }.
    In PUBLIC mode, price-based invalidation rules are paused (`UNAVAILABLE_PUBLIC_MODE`), while
    fundamental/user-supplied condition checks run deterministically.
    Returns status: HOLDING | WEAKENING | BROKEN with full per-condition evidence.
    """
    public_mode = get_settings().public_mode
    metrics = dict(latest_metrics or {})

    # Populate latest EOD close/change ONLY in Personal Mode
    latest_dt = None
    if not public_mode:
        con = bhavcopy_pipeline._connect()
        try:
            bhavcopy_pipeline.ensure_schema(con)
            row = con.execute(
                """
                SELECT close, prev_close, trade_date, deliv_pct
                FROM daily_bars
                WHERE isin = ? AND exchange = 'NSE'
                ORDER BY trade_date DESC LIMIT 1
                """,
                [instrument_id],
            ).fetchone()
            if row:
                metrics.setdefault("close", float(row[0]))
                if row[1] and row[1] > 0:
                    metrics.setdefault("changePercent", round(((row[0] - row[1]) / row[1]) * 100.0, 2))
                if row[3] is not None:
                    metrics.setdefault("deliveryPct", float(row[3]))
                latest_dt = row[2]
        finally:
            con.close()

    broken_count = 0
    weakening_count = 0
    evidence = []

    for c in conditions:
        field = str(c.get("field", ""))
        op = str(c.get("op", "lt")).lower()
        threshold = float(c.get("threshold", 0.0))
        kind = str(c.get("kind", "fundamental")).lower()
        label = str(c.get("label") or f"{field} {op} {threshold}")

        if public_mode and kind == "price":
            evidence.append({
                "label": label,
                "field": field,
                "state": "PAUSED_PUBLIC_MODE",
                "observed": None,
                "threshold": threshold,
                "source": "Public Mode Compliance Lock (Exchange prices off)",
            })
            continue

        val = metrics.get(field)
        if val is None:
            evidence.append({
                "label": label,
                "field": field,
                "state": "NO_DATA",
                "observed": None,
                "threshold": threshold,
                "source": "Missing filing or metric value — never fabricated",
            })
            continue

        val_f = float(val)
        triggered_break = (
            (op == "lt" and val_f < threshold)
            or (op == "lte" and val_f <= threshold)
            or (op == "gt" and val_f > threshold)
            or (op == "gte" and val_f >= threshold)
        )
        # Weakening buffer: within 5% of invalidation threshold
        near_threshold = threshold != 0 and abs(val_f - threshold) / abs(threshold) <= 0.05

        if triggered_break:
            broken_count += 1
            state = "BROKEN"
        elif near_threshold:
            weakening_count += 1
            state = "WEAKENING"
        else:
            state = "HOLDING"

        evidence.append({
            "label": label,
            "field": field,
            "state": state,
            "observed": round(val_f, 4),
            "threshold": threshold,
            "source": f"NSE EOD ({latest_dt})" if kind == "price" and latest_dt else "User/Filing Metric",
        })

    overall = "BROKEN" if broken_count > 0 else ("WEAKENING" if weakening_count > 0 else "HOLDING")
    return {
        "status": overall,
        "checkedAt": datetime.now(timezone.utc).isoformat(),
        "publicMode": public_mode,
        "evidence": evidence,
    }
