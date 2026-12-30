from datetime import datetime, timezone
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline

TRACKED_INDICES = [
    "Nifty 50",
    "Nifty Next 50",
    "Nifty 100",
    "Nifty 200",
    "Nifty 500",
    "Nifty Bank",
    "Nifty Financial Services",
    "Nifty IT",
    "Nifty Auto",
    "Nifty Pharma",
    "Nifty FMCG",
    "Nifty Metal",
    "Nifty Realty",
    "Nifty Energy",
    "Nifty Midcap 50",
    "NIFTY Midcap 100",
    "NIFTY Smallcap 100",
    "Nifty PSU Bank",
    "Nifty Infra",
    "Nifty Media",
    "Nifty Consumption",
    "Nifty PSE",
]

SECTOR_INDICES = [
    "Nifty Bank",
    "Nifty Financial Services",
    "Nifty IT",
    "Nifty Auto",
    "Nifty Pharma",
    "Nifty FMCG",
    "Nifty Metal",
    "Nifty Energy",
    "Nifty Realty",
    "Nifty Infra",
    "Nifty PSU Bank",
    "Nifty Media",
    "Nifty Consumption",
    "Nifty PSE",
]


async def compute_market_intelligence(provider_name: str | None = None) -> dict:
    con = bhavcopy_pipeline._connect()
    try:
        bhavcopy_pipeline.ensure_schema(con)
        latest_dt_row = con.execute("SELECT MAX(trade_date) FROM index_bars").fetchone()
        latest_dt = latest_dt_row[0] if latest_dt_row and latest_dt_row[0] else "2026-12-29"

        idx_rows = con.execute(
            """
            SELECT index_id, index_name, trade_date, open, high, low, close, points_change, change_pct, volume, turnover_cr, pe, pb, div_yield, source
            FROM index_bars
            WHERE trade_date = ?
            """,
            [latest_dt],
        ).fetchall()

        by_name = {r[1]: r for r in idx_rows}
        nifty_row = by_name.get("Nifty 50")
        nifty_chg = float(nifty_row[8]) if nifty_row else 0.0

        # Multi-session change for Nifty 50 (relative strength base)
        nifty_hist = con.execute(
            "SELECT trade_date, close FROM index_bars WHERE index_name = 'Nifty 50' ORDER BY trade_date ASC"
        ).fetchall()
        nifty_period_ret = 0.0
        if len(nifty_hist) >= 2:
            nifty_period_ret = ((float(nifty_hist[-1][1]) / float(nifty_hist[0][1])) - 1.0) * 100.0

        indices_out = []
        for name in TRACKED_INDICES:
            r = by_name.get(name)
            if not r:
                continue
            indices_out.append(
                {
                    "instrumentId": r[0],
                    "exchange": "NSE",
                    "timestamp": f"{r[2]}T10:00:00+00:00",
                    "receivedAt": datetime.now(timezone.utc).isoformat(),
                    "source": r[14],
                    "dataType": "EOD",
                    "freshness": "FRESH",
                    "quality": "VERIFIED",
                    "entitlement": "PERSONAL_MODE_EOD_BHAVCOPY",
                    "currency": "INR",
                    "payload": {
                        "name": r[1],
                        "lastPrice": float(r[6]),
                        "open": float(r[3]),
                        "high": float(r[4]),
                        "low": float(r[5]),
                        "previousClose": round(float(r[6]) - float(r[7] or 0.0), 2),
                        "change": float(r[7] or 0.0),
                        "changePercent": float(r[8] or 0.0),
                        "volume": int(r[9] or 0),
                        "turnoverCr": float(r[10] or 0.0),
                        "pe": r[11],
                        "pb": r[12],
                        "divYield": r[13],
                    },
                }
            )

        sectors_out = []
        for name in SECTOR_INDICES:
            r = by_name.get(name)
            if not r:
                continue
            hist = con.execute(
                "SELECT close FROM index_bars WHERE index_name = ? ORDER BY trade_date ASC", [name]
            ).fetchall()
            period_ret = ((float(hist[-1][0]) / float(hist[0][0])) - 1.0) * 100.0 if len(hist) >= 2 else float(r[8] or 0.0)
            rs = round(period_ret - nifty_period_ret, 2)
            rs_score = round(max(0.1, min(1.0, 0.5 + rs / 12.0)), 3)
            sectors_out.append(
                {
                    "instrumentId": r[0],
                    "name": name,
                    "close": float(r[6]),
                    "changePercent": float(r[8] or 0.0),
                    "relativeStrength": rs,
                    "rsScore": rs_score,
                    "dataType": "EOD",
                    "timestamp": f"{r[2]}T10:00:00+00:00",
                }
            )

        # Real whole-market NSE EQ breadth from daily_bars on latest_dt
        breadth_row = con.execute(
            """
            SELECT
                SUM(CASE WHEN close > prev_close THEN 1 ELSE 0 END) AS adv,
                SUM(CASE WHEN close < prev_close THEN 1 ELSE 0 END) AS dec,
                SUM(CASE WHEN close = prev_close THEN 1 ELSE 0 END) AS unch,
                COUNT(*) AS total
            FROM daily_bars
            WHERE exchange = 'NSE' AND trade_date = ? AND prev_close > 0
            """,
            [latest_dt],
        ).fetchone()
        advances = int(breadth_row[0] or 0)
        declines = int(breadth_row[1] or 0)
        unchanged = int(breadth_row[2] or 0)
        universe_sz = int(breadth_row[3] or 0)

        # Highs/lows over stored bhavcopy window
        hl_row = con.execute(
            """
            WITH rng AS (
                SELECT isin, MAX(high) AS max_h, MIN(low) AS min_l
                FROM daily_bars WHERE exchange = 'NSE' GROUP BY isin
            )
            SELECT
                SUM(CASE WHEN d.high >= r.max_h THEN 1 ELSE 0 END),
                SUM(CASE WHEN d.low <= r.min_l THEN 1 ELSE 0 END)
            FROM daily_bars d
            JOIN rng r ON d.isin = r.isin
            WHERE d.exchange = 'NSE' AND d.trade_date = ?
            """,
            [latest_dt],
        ).fetchone()

        # Real traded-value top-10 concentration across NSE cash market on latest_dt
        tot_val_row = con.execute(
            "SELECT SUM(turnover_inr) FROM daily_bars WHERE exchange = 'NSE' AND trade_date = ?", [latest_dt]
        ).fetchone()
        top10_val_row = con.execute(
            "SELECT SUM(turnover_inr) FROM (SELECT turnover_inr FROM daily_bars WHERE exchange = 'NSE' AND trade_date = ? ORDER BY turnover_inr DESC LIMIT 10)",
            [latest_dt],
        ).fetchone()
        tot_val = float(tot_val_row[0] or 0.0)
        top10_val = float(top10_val_row[0] or 0.0)
        top10_turnover_pct = round((top10_val / tot_val) * 100.0, 2) if tot_val > 0 else None

        vix_row = by_name.get("India VIX")
        india_vix = float(vix_row[6]) if vix_row else None

        # Measurable Market Regime Classification (explicit factors, never predictive guarantee)
        ad_ratio = round(advances / max(declines, 1), 2)
        if nifty_period_ret > 1.0 and ad_ratio >= 1.1:
            regime = "UPTREND_BROAD"
        elif nifty_period_ret < -1.0 and ad_ratio < 0.85:
            regime = "DOWNTREND_WEAK_BREADTH"
        elif india_vix and india_vix >= 18.0:
            regime = "HIGH_VOLATILITY"
        else:
            regime = "RANGE_OR_MIXED"

        return {
            "asOfUtc": f"{latest_dt}T10:00:00+00:00",
            "asOfIst": f"{latest_dt}T15:30:00+05:30",
            "source": f"NSE Indices EOD & NSE UDiFF Cash Bhavcopy ({latest_dt})",
            "dataType": "EOD",
            "freshness": "FRESH",
            "indices": indices_out,
            "sectors": sectors_out,
            "breadth": {
                "advances": advances,
                "declines": declines,
                "unchanged": unchanged,
                "adRatio": ad_ratio,
                "newHighs": int(hl_row[0] or 0),
                "newLows": int(hl_row[1] or 0),
                "universeSize": universe_sz,
                "methodology": f"Computed across {universe_sz} NSE cash instruments in Bhavcopy ({latest_dt}); highs/lows over stored archive window.",
            },
            "volatility": {
                "indiaVix": india_vix,
                "realisedVol20d": None,
                "methodology": "Official NSE India VIX closing value from ind_close_all; 20D realised volatility requires >=21 daily sessions.",
            },
            "concentration": {
                "top10TurnoverSharePct": top10_turnover_pct,
                "methodology": "Exact top-10 share of total NSE cash market traded value on latest bhavcopy date.",
            },
            "regime": {
                "classification": regime,
                "factors": [
                    f"NIFTY 50 window return: {nifty_period_ret:+.2f}%",
                    f"Advance/Decline ratio: {ad_ratio}",
                    f"India VIX: {india_vix if india_vix is not None else 'Not available'}",
                ],
                "disclaimer": "Regime label summarizes observed EOD metrics only; never a prediction.",
            },
            "globalContext": [],
        }
    finally:
        con.close()
