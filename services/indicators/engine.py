import math
from typing import Optional
import numpy as np
from atlas_api.schemas import CandlePayload, IndicatorSeries


def _clean(arr: np.ndarray) -> list[Optional[float]]:
    return [None if (v is None or (isinstance(v, float) and math.isnan(v))) else round(float(v), 8) for v in arr]


def _insufficient(name: str, period: str, required: int, actual: int) -> IndicatorSeries:
    return IndicatorSeries(
        name=name,
        period=period,
        ready=False,
        insufficientReason=f"{name}({period}) requires at least {required} bars; received {actual}.",
        latest=None,
        values=[],
    )


def compute_sma(closes: np.ndarray, period: int = 20) -> IndicatorSeries:
    n = len(closes)
    if n < period:
        return _insufficient("SMA", str(period), period, n)
    out = np.full(n, np.nan, dtype=float)
    csum = np.cumsum(np.insert(closes, 0, 0.0))
    out[period - 1 :] = (csum[period:] - csum[:-period]) / period
    vals = _clean(out)
    return IndicatorSeries(name="SMA", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_ema(closes: np.ndarray, period: int = 20) -> IndicatorSeries:
    """Standard Wilder/TA-style EMA seeded with SMA of first `period` bars."""
    n = len(closes)
    if n < period:
        return _insufficient("EMA", str(period), period, n)
    out = np.full(n, np.nan, dtype=float)
    k = 2.0 / (period + 1.0)
    out[period - 1] = float(np.mean(closes[:period]))
    for i in range(period, n):
        out[i] = closes[i] * k + out[i - 1] * (1.0 - k)
    vals = _clean(out)
    return IndicatorSeries(name="EMA", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_vwap(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, volumes: np.ndarray) -> IndicatorSeries:
    n = len(closes)
    if n < 1:
        return _insufficient("VWAP", "session", 1, n)
    if float(np.sum(volumes)) <= 0:
        return IndicatorSeries(
            name="VWAP",
            period="session",
            ready=False,
            insufficientReason="VWAP requires positive volume; series has zero cumulative volume.",
            latest=None,
            values=[],
        )
    typical = (highs + lows + closes) / 3.0
    cum_pv = np.cumsum(typical * volumes)
    cum_v = np.cumsum(volumes)
    out = np.where(cum_v > 0, cum_pv / cum_v, np.nan)
    vals = _clean(out)
    return IndicatorSeries(name="VWAP", period="session", ready=True, latest=vals[-1], values=vals)


def compute_rsi(closes: np.ndarray, period: int = 14) -> IndicatorSeries:
    """Wilder's RSI(14)."""
    n = len(closes)
    if n < period + 1:
        return _insufficient("RSI", str(period), period + 1, n)
    deltas = np.diff(closes)
    gains = np.where(deltas > 0, deltas, 0.0)
    losses = np.where(deltas < 0, -deltas, 0.0)
    avg_gain = float(np.mean(gains[:period]))
    avg_loss = float(np.mean(losses[:period]))
    out = np.full(n, np.nan, dtype=float)

    def _rsi_val(ag: float, al: float) -> float:
        if al == 0.0:
            return 100.0 if ag > 0 else 50.0
        rs = ag / al
        return 100.0 - (100.0 / (1.0 + rs))

    out[period] = _rsi_val(avg_gain, avg_loss)
    for i in range(period, len(deltas)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        out[i + 1] = _rsi_val(avg_gain, avg_loss)
    vals = _clean(out)
    return IndicatorSeries(name="RSI", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_macd(closes: np.ndarray, fast: int = 12, slow: int = 26, signal: int = 9) -> IndicatorSeries:
    n = len(closes)
    required = slow + signal - 1
    if n < required:
        return _insufficient("MACD", f"{fast},{slow},{signal}", required, n)
    ema_fast = np.array([v if v is not None else np.nan for v in compute_ema(closes, fast).values], dtype=float)
    ema_slow = np.array([v if v is not None else np.nan for v in compute_ema(closes, slow).values], dtype=float)
    macd_line = ema_fast - ema_slow
    valid_idx = np.where(~np.isnan(macd_line))[0]
    sig_line = np.full(n, np.nan, dtype=float)
    k = 2.0 / (signal + 1.0)
    start = valid_idx[0]
    sig_line[start + signal - 1] = float(np.mean(macd_line[start : start + signal]))
    for i in range(start + signal, n):
        sig_line[i] = macd_line[i] * k + sig_line[i - 1] * (1.0 - k)
    hist = macd_line - sig_line
    macd_vals = _clean(macd_line)
    sig_vals = _clean(sig_line)
    hist_vals = _clean(hist)
    return IndicatorSeries(
        name="MACD",
        period=f"{fast},{slow},{signal}",
        ready=True,
        latest={"macd": macd_vals[-1], "signal": sig_vals[-1], "histogram": hist_vals[-1]},
        values=macd_vals,
        extra={"signal": sig_vals, "histogram": hist_vals},
    )


def compute_bollinger(closes: np.ndarray, period: int = 20, num_std: float = 2.0) -> IndicatorSeries:
    n = len(closes)
    if n < period:
        return _insufficient("BB", f"{period},{num_std}", period, n)
    mid = np.full(n, np.nan, dtype=float)
    upper = np.full(n, np.nan, dtype=float)
    lower = np.full(n, np.nan, dtype=float)
    for i in range(period - 1, n):
        win = closes[i - period + 1 : i + 1]
        m = float(np.mean(win))
        s = float(np.std(win, ddof=0))
        mid[i] = m
        upper[i] = m + num_std * s
        lower[i] = m - num_std * s
    m_vals = _clean(mid)
    u_vals = _clean(upper)
    l_vals = _clean(lower)
    return IndicatorSeries(
        name="BB",
        period=f"{period},{num_std}",
        ready=True,
        latest={"middle": m_vals[-1], "upper": u_vals[-1], "lower": l_vals[-1]},
        values=m_vals,
        extra={"upper": u_vals, "lower": l_vals},
    )


def compute_atr(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 14) -> IndicatorSeries:
    n = len(closes)
    if n < period + 1:
        return _insufficient("ATR", str(period), period + 1, n)
    tr = np.zeros(n, dtype=float)
    tr[0] = highs[0] - lows[0]
    for i in range(1, n):
        tr[i] = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
    atr = np.full(n, np.nan, dtype=float)
    atr[period] = float(np.mean(tr[1 : period + 1]))
    for i in range(period + 1, n):
        atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period
    vals = _clean(atr)
    return IndicatorSeries(name="ATR", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_adx(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 14) -> IndicatorSeries:
    n = len(closes)
    required = 2 * period
    if n < required:
        return _insufficient("ADX", str(period), required, n)
    tr = np.zeros(n, dtype=float)
    plus_dm = np.zeros(n, dtype=float)
    minus_dm = np.zeros(n, dtype=float)
    for i in range(1, n):
        tr[i] = max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
        up_move = highs[i] - highs[i - 1]
        down_move = lows[i - 1] - lows[i]
        plus_dm[i] = up_move if (up_move > down_move and up_move > 0) else 0.0
        minus_dm[i] = down_move if (down_move > up_move and down_move > 0) else 0.0

    sm_tr = np.zeros(n, dtype=float)
    sm_plus = np.zeros(n, dtype=float)
    sm_minus = np.zeros(n, dtype=float)
    sm_tr[period] = float(np.sum(tr[1 : period + 1]))
    sm_plus[period] = float(np.sum(plus_dm[1 : period + 1]))
    sm_minus[period] = float(np.sum(minus_dm[1 : period + 1]))

    dx = np.full(n, np.nan, dtype=float)
    plus_di_arr = np.full(n, np.nan, dtype=float)
    minus_di_arr = np.full(n, np.nan, dtype=float)

    for i in range(period, n):
        if i > period:
            sm_tr[i] = sm_tr[i - 1] - (sm_tr[i - 1] / period) + tr[i]
            sm_plus[i] = sm_plus[i - 1] - (sm_plus[i - 1] / period) + plus_dm[i]
            sm_minus[i] = sm_minus[i - 1] - (sm_minus[i - 1] / period) + minus_dm[i]
        if sm_tr[i] > 0:
            pdi = 100.0 * sm_plus[i] / sm_tr[i]
            mdi = 100.0 * sm_minus[i] / sm_tr[i]
            plus_di_arr[i] = pdi
            minus_di_arr[i] = mdi
            denom = pdi + mdi
            dx[i] = 100.0 * abs(pdi - mdi) / denom if denom > 0 else 0.0

    adx = np.full(n, np.nan, dtype=float)
    first_adx_idx = 2 * period - 1
    adx[first_adx_idx] = float(np.nanmean(dx[period : first_adx_idx + 1]))
    for i in range(first_adx_idx + 1, n):
        adx[i] = (adx[i - 1] * (period - 1) + dx[i]) / period
    vals = _clean(adx)
    pdi_vals = _clean(plus_di_arr)
    mdi_vals = _clean(minus_di_arr)
    return IndicatorSeries(
        name="ADX",
        period=str(period),
        ready=True,
        latest={"adx": vals[-1], "plusDI": pdi_vals[-1], "minusDI": mdi_vals[-1]},
        values=vals,
        extra={"plusDI": pdi_vals, "minusDI": mdi_vals},
    )


def compute_supertrend(
    highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 10, multiplier: float = 3.0
) -> IndicatorSeries:
    n = len(closes)
    if n < period + 1:
        return _insufficient("Supertrend", f"{period},{multiplier}", period + 1, n)
    atr_res = compute_atr(highs, lows, closes, period)
    atr = np.array([v if v is not None else np.nan for v in atr_res.values], dtype=float)
    hl2 = (highs + lows) / 2.0
    basic_ub = hl2 + multiplier * atr
    basic_lb = hl2 - multiplier * atr
    final_ub = np.copy(basic_ub)
    final_lb = np.copy(basic_lb)
    st = np.full(n, np.nan, dtype=float)
    direction = np.full(n, 1, dtype=int)

    for i in range(period, n):
        if i == period:
            final_ub[i] = basic_ub[i]
            final_lb[i] = basic_lb[i]
            direction[i] = 1 if closes[i] >= final_ub[i] else -1
            st[i] = final_lb[i] if direction[i] == 1 else final_ub[i]
            continue
        final_ub[i] = basic_ub[i] if (basic_ub[i] < final_ub[i - 1] or closes[i - 1] > final_ub[i - 1]) else final_ub[i - 1]
        final_lb[i] = basic_lb[i] if (basic_lb[i] > final_lb[i - 1] or closes[i - 1] < final_lb[i - 1]) else final_lb[i - 1]
        if st[i - 1] == final_ub[i - 1]:
            direction[i] = 1 if closes[i] > final_ub[i] else -1
        else:
            direction[i] = -1 if closes[i] < final_lb[i] else 1
        st[i] = final_lb[i] if direction[i] == 1 else final_ub[i]

    vals = _clean(st)
    dirs = [None if i < period else ("UP" if direction[i] == 1 else "DOWN") for i in range(n)]
    return IndicatorSeries(
        name="Supertrend",
        period=f"{period},{multiplier}",
        ready=True,
        latest={"value": vals[-1], "direction": dirs[-1]},
        values=vals,
        extra={"direction": dirs},
    )


def compute_stochastic(
    highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, k_period: int = 14, d_period: int = 3
) -> IndicatorSeries:
    n = len(closes)
    required = k_period + d_period - 1
    if n < required:
        return _insufficient("Stochastic", f"{k_period},{d_period}", required, n)
    k_arr = np.full(n, np.nan, dtype=float)
    for i in range(k_period - 1, n):
        hh = float(np.max(highs[i - k_period + 1 : i + 1]))
        ll = float(np.min(lows[i - k_period + 1 : i + 1]))
        k_arr[i] = 50.0 if hh == ll else 100.0 * (closes[i] - ll) / (hh - ll)
    d_arr = np.full(n, np.nan, dtype=float)
    for i in range(k_period + d_period - 2, n):
        d_arr[i] = float(np.mean(k_arr[i - d_period + 1 : i + 1]))
    k_vals = _clean(k_arr)
    d_vals = _clean(d_arr)
    return IndicatorSeries(
        name="Stochastic",
        period=f"{k_period},{d_period}",
        ready=True,
        latest={"k": k_vals[-1], "d": d_vals[-1]},
        values=k_vals,
        extra={"d": d_vals},
    )


def compute_obv(closes: np.ndarray, volumes: np.ndarray) -> IndicatorSeries:
    n = len(closes)
    if n < 2:
        return _insufficient("OBV", "all", 2, n)
    obv = np.zeros(n, dtype=float)
    for i in range(1, n):
        if closes[i] > closes[i - 1]:
            obv[i] = obv[i - 1] + volumes[i]
        elif closes[i] < closes[i - 1]:
            obv[i] = obv[i - 1] - volumes[i]
        else:
            obv[i] = obv[i - 1]
    vals = _clean(obv)
    return IndicatorSeries(name="OBV", period="all", ready=True, latest=vals[-1], values=vals)


def compute_volume_analysis(volumes: np.ndarray, period: int = 20) -> IndicatorSeries:
    n = len(volumes)
    if n < period:
        return _insufficient("VolumeAnalysis", str(period), period, n)
    vol_sma = compute_sma(volumes.astype(float), period)
    rel_vol = []
    for v, avg in zip(volumes, vol_sma.values):
        rel_vol.append(round(float(v) / float(avg), 4) if avg and avg > 0 else None)
    return IndicatorSeries(
        name="VolumeAnalysis",
        period=str(period),
        ready=True,
        latest={"volume": int(volumes[-1]), "volumeSma": vol_sma.latest, "relativeVolume": rel_vol[-1]},
        values=rel_vol,
        extra={"volumeSma": vol_sma.values},
    )


def compute_relative_strength(closes: np.ndarray, benchmark_closes: np.ndarray, lookback: int = 20) -> IndicatorSeries:
    n = min(len(closes), len(benchmark_closes))
    if n < lookback + 1:
        return _insufficient("RelativeStrength", str(lookback), lookback + 1, n)
    c = closes[-n:]
    b = benchmark_closes[-n:]
    ratio = np.where(b > 0, c / b, np.nan)
    rs_perf = np.full(n, np.nan, dtype=float)
    for i in range(lookback, n):
        ret_asset = (c[i] / c[i - lookback]) - 1.0
        ret_bench = (b[i] / b[i - lookback]) - 1.0
        rs_perf[i] = (ret_asset - ret_bench) * 100.0
    vals = _clean(rs_perf)
    return IndicatorSeries(
        name="RelativeStrength",
        period=str(lookback),
        ready=True,
        latest={"outperformancePct": vals[-1], "ratio": round(float(ratio[-1]), 6)},
        values=vals,
        extra={"ratio": _clean(ratio)},
    )


def compute_wma(closes: np.ndarray, period: int = 20) -> IndicatorSeries:
    n = len(closes)
    if n < period:
        return _insufficient("WMA", str(period), period, n)
    weights = np.arange(1, period + 1, dtype=float)
    denom = float(np.sum(weights))
    out = np.full(n, np.nan, dtype=float)
    for i in range(period - 1, n):
        out[i] = float(np.dot(closes[i - period + 1 : i + 1], weights) / denom)
    vals = _clean(out)
    return IndicatorSeries(name="WMA", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_roc(closes: np.ndarray, period: int = 12) -> IndicatorSeries:
    n = len(closes)
    if n < period + 1:
        return _insufficient("ROC", str(period), period + 1, n)
    out = np.full(n, np.nan, dtype=float)
    for i in range(period, n):
        if closes[i - period] != 0:
            out[i] = ((closes[i] - closes[i - period]) / closes[i - period]) * 100.0
    vals = _clean(out)
    return IndicatorSeries(name="ROC", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_williams_r(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 14) -> IndicatorSeries:
    n = len(closes)
    if n < period:
        return _insufficient("WilliamsR", str(period), period, n)
    out = np.full(n, np.nan, dtype=float)
    for i in range(period - 1, n):
        hh = float(np.max(highs[i - period + 1 : i + 1]))
        ll = float(np.min(lows[i - period + 1 : i + 1]))
        out[i] = -50.0 if hh == ll else -100.0 * (hh - closes[i]) / (hh - ll)
    vals = _clean(out)
    return IndicatorSeries(name="WilliamsR", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_cci(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 20) -> IndicatorSeries:
    n = len(closes)
    if n < period:
        return _insufficient("CCI", str(period), period, n)
    tp = (highs + lows + closes) / 3.0
    out = np.full(n, np.nan, dtype=float)
    for i in range(period - 1, n):
        win = tp[i - period + 1 : i + 1]
        sma_tp = float(np.mean(win))
        mad = float(np.mean(np.abs(win - sma_tp)))
        out[i] = 0.0 if mad == 0 else (tp[i] - sma_tp) / (0.015 * mad)
    vals = _clean(out)
    return IndicatorSeries(name="CCI", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_donchian(highs: np.ndarray, lows: np.ndarray, period: int = 20) -> IndicatorSeries:
    n = len(highs)
    if n < period:
        return _insufficient("Donchian", str(period), period, n)
    upper = np.full(n, np.nan, dtype=float)
    lower = np.full(n, np.nan, dtype=float)
    mid = np.full(n, np.nan, dtype=float)
    for i in range(period - 1, n):
        u = float(np.max(highs[i - period + 1 : i + 1]))
        l = float(np.min(lows[i - period + 1 : i + 1]))
        upper[i] = u
        lower[i] = l
        mid[i] = (u + l) / 2.0
    u_v, l_v, m_v = _clean(upper), _clean(lower), _clean(mid)
    return IndicatorSeries(
        name="Donchian",
        period=str(period),
        ready=True,
        latest={"upper": u_v[-1], "middle": m_v[-1], "lower": l_v[-1]},
        values=m_v,
        extra={"upper": u_v, "lower": l_v},
    )


def compute_keltner(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, period: int = 20, mult: float = 2.0) -> IndicatorSeries:
    n = len(closes)
    if n < period + 1:
        return _insufficient("Keltner", f"{period},{mult}", period + 1, n)
    mid_res = compute_ema(closes, period)
    atr_res = compute_atr(highs, lows, closes, period)
    mid = np.array([v if v is not None else np.nan for v in mid_res.values], dtype=float)
    atr = np.array([v if v is not None else np.nan for v in atr_res.values], dtype=float)
    upper = _clean(mid + mult * atr)
    lower = _clean(mid - mult * atr)
    m_v = _clean(mid)
    return IndicatorSeries(
        name="Keltner",
        period=f"{period},{mult}",
        ready=True,
        latest={"middle": m_v[-1], "upper": upper[-1], "lower": lower[-1]},
        values=m_v,
        extra={"upper": upper, "lower": lower},
    )


def compute_ichimoku(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray) -> IndicatorSeries:
    n = len(closes)
    if n < 52:
        return _insufficient("Ichimoku", "9,26,52", 52, n)
    def _mid(arr_h, arr_l, p):
        res = np.full(n, np.nan, dtype=float)
        for i in range(p - 1, n):
            res[i] = (float(np.max(arr_h[i - p + 1 : i + 1])) + float(np.min(arr_l[i - p + 1 : i + 1]))) / 2.0
        return res
    tenkan = _mid(highs, lows, 9)
    kijun = _mid(highs, lows, 26)
    span_a = (tenkan + kijun) / 2.0
    span_b = _mid(highs, lows, 52)
    t_v, k_v, a_v, b_v = _clean(tenkan), _clean(kijun), _clean(span_a), _clean(span_b)
    return IndicatorSeries(
        name="Ichimoku",
        period="9,26,52",
        ready=True,
        latest={"tenkan": t_v[-1], "kijun": k_v[-1], "senkouA": a_v[-1], "senkouB": b_v[-1]},
        values=t_v,
        extra={"kijun": k_v, "senkouA": a_v, "senkouB": b_v},
    )


def compute_mfi(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, volumes: np.ndarray, period: int = 14) -> IndicatorSeries:
    n = len(closes)
    if n < period + 1:
        return _insufficient("MFI", str(period), period + 1, n)
    if float(np.sum(volumes)) <= 0:
        return IndicatorSeries(name="MFI", period=str(period), ready=False, insufficientReason="MFI requires positive volume.", values=[])
    tp = (highs + lows + closes) / 3.0
    rmf = tp * volumes
    pos_mf = np.zeros(n, dtype=float)
    neg_mf = np.zeros(n, dtype=float)
    for i in range(1, n):
        if tp[i] > tp[i - 1]:
            pos_mf[i] = rmf[i]
        elif tp[i] < tp[i - 1]:
            neg_mf[i] = rmf[i]
    out = np.full(n, np.nan, dtype=float)
    for i in range(period, n):
        p_sum = float(np.sum(pos_mf[i - period + 1 : i + 1]))
        n_sum = float(np.sum(neg_mf[i - period + 1 : i + 1]))
        if n_sum == 0:
            out[i] = 100.0 if p_sum > 0 else 50.0
        else:
            out[i] = 100.0 - (100.0 / (1.0 + p_sum / n_sum))
    vals = _clean(out)
    return IndicatorSeries(name="MFI", period=str(period), ready=True, latest=vals[-1], values=vals)


def compute_accumulation_distribution(highs: np.ndarray, lows: np.ndarray, closes: np.ndarray, volumes: np.ndarray) -> IndicatorSeries:
    n = len(closes)
    if n < 2:
        return _insufficient("AccumDist", "all", 2, n)
    ad = np.zeros(n, dtype=float)
    for i in range(n):
        rng = highs[i] - lows[i]
        mfm = ((closes[i] - lows[i]) - (highs[i] - closes[i])) / rng if rng > 0 else 0.0
        ad[i] = (ad[i - 1] if i > 0 else 0.0) + mfm * volumes[i]
    vals = _clean(ad)
    return IndicatorSeries(name="AccumDist", period="all", ready=True, latest=vals[-1], values=vals)


def compute_all_indicators(
    candles: list[CandlePayload],
    benchmark_candles: Optional[list[CandlePayload]] = None,
) -> dict[str, IndicatorSeries]:
    highs = np.array([c.high for c in candles], dtype=float)
    lows = np.array([c.low for c in candles], dtype=float)
    closes = np.array([c.close for c in candles], dtype=float)
    volumes = np.array([c.volume for c in candles], dtype=float)

    res: dict[str, IndicatorSeries] = {
        "sma20": compute_sma(closes, 20),
        "ema20": compute_ema(closes, 20),
        "ema50": compute_ema(closes, 50),
        "wma20": compute_wma(closes, 20),
        "vwap": compute_vwap(highs, lows, closes, volumes),
        "rsi14": compute_rsi(closes, 14),
        "macd": compute_macd(closes, 12, 26, 9),
        "bollinger": compute_bollinger(closes, 20, 2.0),
        "keltner": compute_keltner(highs, lows, closes, 20, 2.0),
        "donchian": compute_donchian(highs, lows, 20),
        "atr14": compute_atr(highs, lows, closes, 14),
        "adx14": compute_adx(highs, lows, closes, 14),
        "supertrend": compute_supertrend(highs, lows, closes, 10, 3.0),
        "ichimoku": compute_ichimoku(highs, lows, closes),
        "stochastic": compute_stochastic(highs, lows, closes, 14, 3),
        "cci20": compute_cci(highs, lows, closes, 20),
        "roc12": compute_roc(closes, 12),
        "williamsR14": compute_williams_r(highs, lows, closes, 14),
        "obv": compute_obv(closes, volumes),
        "mfi14": compute_mfi(highs, lows, closes, volumes, 14),
        "accumDist": compute_accumulation_distribution(highs, lows, closes, volumes),
        "volume": compute_volume_analysis(volumes, 20),
    }
    if benchmark_candles:
        b_closes = np.array([c.close for c in benchmark_candles], dtype=float)
        res["relativeStrength"] = compute_relative_strength(closes, b_closes, 20)
    return res
