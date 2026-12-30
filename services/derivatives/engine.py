import math
from datetime import datetime, timezone
from typing import Literal, Optional


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def black_scholes(
    *,
    spot: float,
    strike: float,
    time_years: float,
    rate: float,
    vol: float,
    option_type: Literal["CE", "PE"],
) -> dict[str, float]:
    """
    Black-Scholes-Merton European option price & Greeks.
    theta is returned per calendar day; vega per 1% (0.01) vol move; rho per 1% rate move.
    """
    t = max(time_years, 1e-6)
    v = max(vol, 1e-6)
    sqrt_t = math.sqrt(t)
    d1 = (math.log(spot / strike) + (rate + 0.5 * v * v) * t) / (v * sqrt_t)
    d2 = d1 - v * sqrt_t
    disc = math.exp(-rate * t)
    pdf_d1 = _norm_pdf(d1)

    if option_type == "CE":
        price = spot * _norm_cdf(d1) - strike * disc * _norm_cdf(d2)
        delta = _norm_cdf(d1)
        theta_annual = -(spot * pdf_d1 * v) / (2.0 * sqrt_t) - rate * strike * disc * _norm_cdf(d2)
        rho = strike * t * disc * _norm_cdf(d2) * 0.01
    else:
        price = strike * disc * _norm_cdf(-d2) - spot * _norm_cdf(-d1)
        delta = _norm_cdf(d1) - 1.0
        theta_annual = -(spot * pdf_d1 * v) / (2.0 * sqrt_t) + rate * strike * disc * _norm_cdf(-d2)
        rho = -strike * t * disc * _norm_cdf(-d2) * 0.01

    gamma = pdf_d1 / (spot * v * sqrt_t)
    vega = spot * pdf_d1 * sqrt_t * 0.01
    theta_daily = theta_annual / 365.0

    return {
        "price": round(price, 6),
        "delta": round(delta, 6),
        "gamma": round(gamma, 8),
        "theta": round(theta_daily, 6),
        "vega": round(vega, 6),
        "rho": round(rho, 6),
    }


def implied_volatility(
    *,
    market_price: float,
    spot: float,
    strike: float,
    time_years: float,
    rate: float,
    option_type: Literal["CE", "PE"],
) -> Optional[float]:
    if market_price <= 0 or spot <= 0 or strike <= 0 or time_years <= 0:
        return None
    low, high = 0.005, 3.0
    for _ in range(80):
        mid = 0.5 * (low + high)
        est = black_scholes(spot=spot, strike=strike, time_years=time_years, rate=rate, vol=mid, option_type=option_type)["price"]
        if abs(est - market_price) < 1e-6:
            return round(mid, 6)
        if est < market_price:
            low = mid
        else:
            high = mid
    return round(0.5 * (low + high), 6)


def compute_max_pain(strikes: list[dict]) -> float:
    """Strike minimizing total option buyer intrinsic payout at expiry."""
    if not strikes:
        return 0.0
    best_strike = strikes[0]["strike"]
    min_payout = float("inf")
    for s_row in strikes:
        expiry_spot = s_row["strike"]
        payout = 0.0
        for row in strikes:
            k = row["strike"]
            payout += max(0.0, expiry_spot - k) * row["callOi"]
            payout += max(0.0, k - expiry_spot) * row["putOi"]
        if payout < min_payout:
            min_payout = payout
            best_strike = expiry_spot
    return float(best_strike)


def build_theoretical_option_chain(
    *,
    underlying: str,
    spot: float,
    annual_vol: float,
    expiry: str = "2027-01-07",
    days_to_expiry: int = 8,
    risk_free_rate: float = 0.065,
    source: str = "ATLAS Black-Scholes Theoretical Chain (SIMULATED)",
) -> dict:
    """
    Generates an explicitly SIMULATED theoretical option chain anchored to real spot & India VIX.
    Uses a smooth skew curve and deterministic OI bell-profile around spot/round strikes.
    """
    step = 50.0 if spot > 10000 else (20.0 if spot > 1000 else 10.0)
    atm = round(spot / step) * step
    t_years = max(days_to_expiry, 1) / 365.0
    rows: list[dict] = []
    total_call_oi = 0
    total_put_oi = 0
    total_call_vol = 0
    total_put_vol = 0

    for offset in range(-8, 9):
        k = atm + offset * step
        moneyness = (k - spot) / spot
        # Realistic volatility smile/skew (puts slightly richer IV than upside calls)
        call_iv = max(0.07, annual_vol - moneyness * 0.22 + (moneyness * moneyness) * 1.1)
        put_iv = max(0.07, annual_vol - moneyness * 0.26 + (moneyness * moneyness) * 1.2)
        c_bs = black_scholes(spot=spot, strike=k, time_years=t_years, rate=risk_free_rate, vol=call_iv, option_type="CE")
        p_bs = black_scholes(spot=spot, strike=k, time_years=t_years, rate=risk_free_rate, vol=put_iv, option_type="PE")

        # Deterministic theoretical OI distribution anchored to round-number support/resistance
        dist_call = max(0.0, offset)
        dist_put = max(0.0, -offset)
        round_boost = 1.45 if int(k) % int(step * 4) == 0 else 1.0
        call_oi = int((1_800_000 * math.exp(-0.18 * (dist_call - 2.0) ** 2) + 350_000) * round_boost)
        put_oi = int((1_950_000 * math.exp(-0.18 * (dist_put - 2.0) ** 2) + 380_000) * round_boost)
        call_vol = int(call_oi * 0.42)
        put_vol = int(put_oi * 0.44)
        total_call_oi += call_oi
        total_put_oi += put_oi
        total_call_vol += call_vol
        total_put_vol += put_vol

        rows.append(
            {
                "strike": k,
                "callOi": call_oi,
                "callOiChange": int(call_oi * 0.08 * (1 if offset >= 0 else -0.4)),
                "callVolume": call_vol,
                "callIv": round(call_iv * 100.0, 2),
                "callLtp": round(c_bs["price"], 2),
                "callGreeks": {g: c_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
                "putOi": put_oi,
                "putOiChange": int(put_oi * 0.09 * (1 if offset <= 0 else -0.35)),
                "putVolume": put_vol,
                "putIv": round(put_iv * 100.0, 2),
                "putLtp": round(p_bs["price"], 2),
                "putGreeks": {g: p_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
            }
        )

    return {
        "underlying": underlying,
        "spotPrice": round(spot, 2),
        "expiry": expiry,
        "daysToExpiry": days_to_expiry,
        "riskFreeRate": risk_free_rate,
        "dataType": "SIMULATED",
        "freshness": "FRESH",
        "source": source,
        "timestampIst": datetime.now(timezone.utc).isoformat(),
        "methodologyNote": "Theoretical Black-Scholes prices/Greeks and deterministic OI distribution anchored to spot & India VIX. Not executable exchange order-book data.",
        "pcrOi": round(total_put_oi / max(total_call_oi, 1), 3),
        "pcrVolume": round(total_put_vol / max(total_call_vol, 1), 3),
        "maxPain": compute_max_pain(rows),
        "ivPercentile": None,
        "ivPercentileNote": "Insufficient historical IV surface archive for IV percentile; requires >= 252 daily option snapshots.",
        "strikes": rows,
    }


def evaluate_option_strategy(
    *,
    spot: float,
    legs: list[dict],
    lot_size: int = 75,
    days_to_expiry: int = 8,
    vol: float = 0.135,
    rate: float = 0.065,
) -> dict:
    """
    legs: [{side: 'BUY'|'SELL', optionType: 'CE'|'PE', strike: float, premium: float, qtyLots: int}]
    Computes exact expiry payoff curve, breakevens, max profit/loss, and net Greeks.
    """
    if not legs:
        raise ValueError("Strategy requires at least one leg")

    strikes = [float(l["strike"]) for l in legs]
    lo = min(min(strikes), spot) * 0.90
    hi = max(max(strikes), spot) * 1.10
    grid = [round(lo + (hi - lo) * i / 120.0, 2) for i in range(121)]
    t_years = max(days_to_expiry, 1) / 365.0

    payoff_points = []
    net_greeks = {"delta": 0.0, "gamma": 0.0, "theta": 0.0, "vega": 0.0, "rho": 0.0}

    for leg in legs:
        sign = 1.0 if leg["side"] == "BUY" else -1.0
        qty = int(leg.get("qtyLots", 1)) * lot_size
        bs = black_scholes(
            spot=spot,
            strike=float(leg["strike"]),
            time_years=t_years,
            rate=rate,
            vol=vol,
            option_type=leg["optionType"],
        )
        for g in net_greeks:
            net_greeks[g] += sign * qty * bs[g]

    for s in grid:
        pnl = 0.0
        for leg in legs:
            sign = 1.0 if leg["side"] == "BUY" else -1.0
            qty = int(leg.get("qtyLots", 1)) * lot_size
            k = float(leg["strike"])
            prem = float(leg["premium"])
            intrinsic = max(0.0, s - k) if leg["optionType"] == "CE" else max(0.0, k - s)
            pnl += sign * (intrinsic - prem) * qty
        payoff_points.append({"spot": s, "pnl": round(pnl, 2)})

    pnls = [p["pnl"] for p in payoff_points]
    breakevens = []
    for i in range(1, len(payoff_points)):
        y0, y1 = payoff_points[i - 1]["pnl"], payoff_points[i]["pnl"]
        if (y0 <= 0 < y1) or (y0 >= 0 > y1):
            x0, x1 = payoff_points[i - 1]["spot"], payoff_points[i]["spot"]
            frac = abs(y0) / (abs(y0) + abs(y1)) if (abs(y0) + abs(y1)) > 0 else 0.5
            breakevens.append(round(x0 + frac * (x1 - x0), 2))

    # Check unbounded tails
    slope_right = payoff_points[-1]["pnl"] - payoff_points[-2]["pnl"]
    slope_left = payoff_points[0]["pnl"] - payoff_points[1]["pnl"]
    max_profit = None if (slope_right > 1 or slope_left > 1) else round(max(pnls), 2)
    max_loss = None if (slope_right < -1 or slope_left < -1) else round(min(pnls), 2)

    return {
        "spot": spot,
        "lotSize": lot_size,
        "maxProfit": max_profit,
        "maxLoss": max_loss,
        "unlimitedProfit": max_profit is None,
        "unlimitedLoss": max_loss is None,
        "breakevens": breakevens,
        "netGreeks": {k: round(v, 4) for k, v in net_greeks.items()},
        "payoffCurve": payoff_points,
        "dataType": "SIMULATED",
        "methodology": "Theoretical expiry intrinsic payoff and Black-Scholes Greeks.",
    }
