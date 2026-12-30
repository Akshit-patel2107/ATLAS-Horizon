import csv
import io
from collections import defaultdict
from datetime import datetime, timezone

from atlas_services.derivatives.engine import black_scholes, compute_max_pain


def parse_option_chain_csv(text: str, *, filename: str = "uploaded.csv") -> dict:
    """
    Parses a bounded user-imported option chain CSV into the canonical OptionChainSnapshot schema.
    Computes PCR(OI), PCR(Volume), Max Pain, and Black-Scholes Greeks from imported LTP/IV/spot.
    """
    reader = csv.DictReader(io.StringIO(text))
    by_strike: dict[float, dict] = defaultdict(dict)
    underlying = "NSE:IDX:NIFTY50"
    expiry = "2027-01-07"
    spot = 0.0
    ts_ist = datetime.now(timezone.utc).isoformat()
    source = f"User CSV Import ({filename})"

    for row in reader:
        strike = float(row["strike"])
        opt_type = row["option_type"].strip().upper()
        if opt_type not in ("CE", "PE"):
            raise ValueError(f"Invalid option_type '{opt_type}' at strike {strike}; expected CE or PE")
        underlying = row.get("underlying") or underlying
        expiry = row.get("expiry") or expiry
        spot = float(row.get("spot_price") or spot or strike)
        ts_ist = row.get("timestamp_ist") or ts_ist
        source = row.get("source") or source
        by_strike[strike][opt_type] = {
            "oi": int(float(row.get("oi") or 0)),
            "oi_change": int(float(row.get("oi_change") or 0)),
            "volume": int(float(row.get("volume") or 0)),
            "iv": float(row.get("iv") or 13.5),
            "ltp": float(row.get("ltp") or 0.0),
        }

    if not by_strike:
        raise ValueError("No valid option chain rows found in CSV")

    rows = []
    total_call_oi = total_put_oi = total_call_vol = total_put_vol = 0
    t_years = 8.0 / 365.0
    rate = 0.065

    for k in sorted(by_strike.keys()):
        ce = by_strike[k].get("CE", {"oi": 0, "oi_change": 0, "volume": 0, "iv": 13.5, "ltp": 0.0})
        pe = by_strike[k].get("PE", {"oi": 0, "oi_change": 0, "volume": 0, "iv": 13.5, "ltp": 0.0})
        c_bs = black_scholes(spot=spot, strike=k, time_years=t_years, rate=rate, vol=max(ce["iv"] / 100.0, 0.01), option_type="CE")
        p_bs = black_scholes(spot=spot, strike=k, time_years=t_years, rate=rate, vol=max(pe["iv"] / 100.0, 0.01), option_type="PE")

        total_call_oi += ce["oi"]
        total_put_oi += pe["oi"]
        total_call_vol += ce["volume"]
        total_put_vol += pe["volume"]

        rows.append(
            {
                "strike": k,
                "callOi": ce["oi"],
                "callOiChange": ce["oi_change"],
                "callVolume": ce["volume"],
                "callIv": round(ce["iv"], 2),
                "callLtp": round(ce["ltp"], 2),
                "callGreeks": {g: c_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
                "putOi": pe["oi"],
                "putOiChange": pe["oi_change"],
                "putVolume": pe["volume"],
                "putIv": round(pe["iv"], 2),
                "putLtp": round(pe["ltp"], 2),
                "putGreeks": {g: p_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
            }
        )

    return {
        "underlying": underlying,
        "spotPrice": round(spot, 2),
        "expiry": expiry,
        "daysToExpiry": 8,
        "riskFreeRate": rate,
        "dataType": "HISTORICAL",
        "freshness": "FRESH",
        "source": source,
        "timestampIst": ts_ist,
        "methodologyNote": "User-imported CSV option chain; Greeks estimated via Black-Scholes from imported IV and spot.",
        "pcrOi": round(total_put_oi / max(total_call_oi, 1), 3),
        "pcrVolume": round(total_put_vol / max(total_call_vol, 1), 3),
        "maxPain": compute_max_pain(rows),
        "ivPercentile": None,
        "ivPercentileNote": "Insufficient historical IV surface archive for IV percentile; requires >= 252 daily snapshots.",
        "strikes": rows,
    }
