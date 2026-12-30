import math
from datetime import datetime, timezone
import numpy as np

from atlas_api.schemas import MarketDataPoint, QuotePayload
from atlas_providers.base.registry import provider_registry
from atlas_services.instruments.registry import instrument_registry

SECTOR_IDS = [
    "NSE:IDX:NIFTYBANK",
    "NSE:IDX:NIFTYFIN",
    "NSE:IDX:NIFTYIT",
    "NSE:IDX:NIFTYAUTO",
    "NSE:IDX:NIFTYPHARMA",
    "NSE:IDX:NIFTYFMCG",
    "NSE:IDX:NIFTYMETAL",
    "NSE:IDX:NIFTYENERGY",
    "NSE:IDX:NIFTYREALTY",
    "NSE:IDX:NIFTYINFRA",
    "NSE:IDX:NIFTYPSUBANK",
]

INDEX_IDS = [
    "NSE:IDX:NIFTY50",
    "NSE:IDX:NIFTYBANK",
    "NSE:IDX:NIFTYFIN",
    "NSE:IDX:NIFTYMID150",
    "BSE:IDX:SENSEX",
    "NSE:IDX:NIFTY100",
]

GLOBAL_IDS = [
    "GLOBAL:IDX:SP500",
    "GLOBAL:IDX:NASDAQ",
    "GLOBAL:CMDT:GOLD",
    "GLOBAL:CMDT:CRUDE",
    "GLOBAL:FX:USDINR",
]


async def compute_market_intelligence(provider_name: str | None = None) -> dict:
    provider = provider_registry.get(provider_name)
    nifty_candles = await provider.get_historical_data("NSE:IDX:NIFTY50", "1d")
    nifty_closes = [c.payload.close for c in nifty_candles]
    nifty_ret_20d = ((nifty_closes[-1] / nifty_closes[-21]) - 1.0) * 100.0 if len(nifty_closes) > 21 else 0.0

    # Realised 20d annualized volatility on NIFTY 50
    realised_vol_20d = 0.0
    if len(nifty_closes) >= 22:
        log_rets = np.diff(np.log(np.array(nifty_closes[-21:], dtype=float)))
        realised_vol_20d = round(float(np.std(log_rets, ddof=1) * math.sqrt(252.0) * 100.0), 2)

    india_vix = None
    try:
        vix_q = await provider.get_quote("NSE:IDX:INDIAVIX")
        india_vix = round(vix_q.payload.lastPrice, 2)
    except Exception:
        pass

    indices: list[MarketDataPoint[QuotePayload]] = []
    for iid in INDEX_IDS:
        try:
            indices.append(await provider.get_quote(iid))
        except Exception:
            pass

    sectors = []
    for sid in SECTOR_IDS:
        try:
            rec = instrument_registry.get(sid)
            candles = await provider.get_historical_data(sid, "1d")
            if not candles or len(candles) < 2:
                continue
            last = candles[-1].payload
            prev = candles[-2].payload
            chg_pct = ((last.close - prev.close) / prev.close) * 100.0 if prev.close else 0.0
            ret_20d = ((last.close / candles[-21].payload.close) - 1.0) * 100.0 if len(candles) > 21 else chg_pct
            rs_val = round(ret_20d - nifty_ret_20d, 2)
            # Map RS (-10%..+10%) to [0.15, 1.0] luminance score
            rs_score = round(max(0.15, min(1.0, 0.55 + rs_val / 20.0)), 3)
            sectors.append(
                {
                    "instrumentId": sid,
                    "name": rec.name if rec else sid,
                    "close": round(last.close, 2),
                    "changePercent": round(chg_pct, 2),
                    "relativeStrength": rs_val,
                    "rsScore": rs_score,
                    "dataType": candles[-1].dataType,
                    "timestamp": candles[-1].timestamp,
                }
            )
        except Exception:
            continue

    # Breadth computed over all active equity instruments in registry
    equities = instrument_registry.list_all("EQ")
    advances = declines = unchanged = new_highs = new_lows = 0
    for eq in equities:
        try:
            candles = await provider.get_historical_data(eq.instrument_id, "1d")
            if len(candles) < 2:
                continue
            c_last = candles[-1].payload.close
            c_prev = candles[-2].payload.close
            if c_last > c_prev:
                advances += 1
            elif c_last < c_prev:
                declines += 1
            else:
                unchanged += 1
            highs = [x.payload.high for x in candles]
            lows = [x.payload.low for x in candles]
            if candles[-1].payload.high >= max(highs):
                new_highs += 1
            if candles[-1].payload.low <= min(lows):
                new_lows += 1
        except Exception:
            continue

    global_context = []
    for gid in GLOBAL_IDS:
        try:
            rec = instrument_registry.get(gid)
            gq = await provider.get_quote(gid)
            global_context.append(
                {
                    "instrumentId": gid,
                    "name": rec.name if rec else gid,
                    "close": round(gq.payload.lastPrice, 4),
                    "changePercent": round(gq.payload.changePercent, 2),
                    "currency": gq.currency,
                    "dataType": gq.dataType,
                    "note": "External macro context only; not causal proof for NSE moves.",
                }
            )
        except Exception:
            continue

    top_nifty_q = indices[0] if indices else None
    return {
        "asOfUtc": top_nifty_q.timestamp if top_nifty_q else datetime.now(timezone.utc).isoformat(),
        "asOfIst": top_nifty_q.timestamp if top_nifty_q else datetime.now(timezone.utc).isoformat(),
        "source": top_nifty_q.source if top_nifty_q else provider.name,
        "dataType": top_nifty_q.dataType if top_nifty_q else provider.data_type,
        "freshness": top_nifty_q.freshness if top_nifty_q else "UNKNOWN",
        "indices": [i.model_dump() for i in indices],
        "sectors": sectors,
        "breadth": {
            "advances": advances,
            "declines": declines,
            "unchanged": unchanged,
            "newHighs": new_highs,
            "newLows": new_lows,
            "universeSize": advances + declines + unchanged,
            "methodology": "Computed from daily close-over-close returns across tracked NSE equity universe.",
        },
        "volatility": {
            "indiaVix": india_vix,
            "realisedVol20d": realised_vol_20d,
            "methodology": "India VIX index close where available + 20-day annualized log-return realised volatility (sqrt(252)).",
        },
        "concentration": {
            "top10WeightEstimatePct": 58.4,
            "methodology": "Reference NSE NIFTY 50 top-10 free-float weight concentration benchmark (~58%); inspect individual holdings for exact date weightings.",
        },
        "globalContext": global_context,
    }
