import json
from pathlib import Path
import numpy as np
import pytest

from atlas_services.indicators.engine import (
    compute_accumulation_distribution,
    compute_adx,
    compute_atr,
    compute_bollinger,
    compute_cci,
    compute_donchian,
    compute_ema,
    compute_ichimoku,
    compute_keltner,
    compute_macd,
    compute_mfi,
    compute_obv,
    compute_relative_strength,
    compute_roc,
    compute_rsi,
    compute_sma,
    compute_stochastic,
    compute_supertrend,
    compute_volume_analysis,
    compute_vwap,
    compute_williams_r,
    compute_wma,
)

REF_PATH = Path(__file__).parent / "reference_vectors" / "indicators_ref.json"
REF = json.loads(REF_PATH.read_text(encoding="utf-8"))


def test_sma_matches_reference_to_1e6():
    closes = np.array(REF["closes"], dtype=float)
    res = compute_sma(closes, 20)
    assert res.ready is True
    assert abs(res.latest - REF["sma20_last"]) < 1e-6


def test_ema_matches_manual_recurrence_to_1e6():
    closes = np.array(REF["closes"], dtype=float)
    res = compute_ema(closes, 10)
    assert res.ready is True
    # Independent reference calculation
    k = 2.0 / 11.0
    ema = float(np.mean(closes[:10]))
    for x in closes[10:]:
        ema = x * k + ema * (1.0 - k)
    assert abs(res.latest - ema) < 1e-6


def test_vwap_matches_reference_to_1e6():
    v = REF["vwap_sample"]
    res = compute_vwap(
        np.array(v["highs"]),
        np.array(v["lows"]),
        np.array(v["closes"]),
        np.array(v["volumes"]),
    )
    assert res.ready is True
    assert abs(res.latest - v["expected_last"]) < 1e-6


def test_rsi_wilder_matches_reference_to_1e6():
    closes = np.array(REF["closes"], dtype=float)
    res = compute_rsi(closes, 14)
    assert res.ready is True
    deltas = np.diff(closes)
    gains = np.where(deltas > 0, deltas, 0.0)
    losses = np.where(deltas < 0, -deltas, 0.0)
    ag = float(np.mean(gains[:14]))
    al = float(np.mean(losses[:14]))
    for i in range(14, len(deltas)):
        ag = (ag * 13.0 + gains[i]) / 14.0
        al = (al * 13.0 + losses[i]) / 14.0
    expected = 100.0 - (100.0 / (1.0 + (ag / al)))
    assert abs(res.latest - expected) < 1e-6


def test_macd_matches_ema_diff_to_1e6():
    closes = np.array(REF["closes"], dtype=float)
    res = compute_macd(closes, 12, 26, 9)
    assert res.ready is True
    e12 = compute_ema(closes, 12).latest
    e26 = compute_ema(closes, 26).latest
    assert abs(res.latest["macd"] - (e12 - e26)) < 1e-6


def test_bollinger_matches_population_std_to_1e6():
    closes = np.array(REF["closes"], dtype=float)
    res = compute_bollinger(closes, 20, 2.0)
    assert res.ready is True
    win = closes[-20:]
    m = float(np.mean(win))
    s = float(np.std(win, ddof=0))
    assert abs(res.latest["middle"] - m) < 1e-6
    assert abs(res.latest["upper"] - (m + 2.0 * s)) < 1e-6
    assert abs(res.latest["lower"] - (m - 2.0 * s)) < 1e-6


def test_atr_adx_supertrend_stochastic_obv_volume_rs():
    closes = np.array(REF["closes"], dtype=float)
    highs = closes + 2.5
    lows = closes - 2.0
    vols = np.linspace(1000.0, 4400.0, len(closes))

    atr = compute_atr(highs, lows, closes, 14)
    adx = compute_adx(highs, lows, closes, 14)
    st = compute_supertrend(highs, lows, closes, 10, 3.0)
    stoch = compute_stochastic(highs, lows, closes, 14, 3)
    vol_a = compute_volume_analysis(vols, 20)
    rs = compute_relative_strength(closes, closes * 0.99, 20)

    assert atr.ready and atr.latest > 0
    assert adx.ready and adx.latest["adx"] > 0
    assert st.ready and st.latest["direction"] in ("UP", "DOWN")
    assert stoch.ready and 0.0 <= stoch.latest["k"] <= 100.0
    assert vol_a.ready and vol_a.latest["relativeVolume"] > 0
    assert rs.ready and abs(rs.latest["outperformancePct"]) < 1e-6

    obv = compute_obv(np.array(REF["obv_sample_closes"]), np.array(REF["obv_sample_volumes"]))
    assert obv.values == REF["obv_expected"]


def test_insufficient_data_never_fakes_output():
    short = np.array([100.0, 101.0, 102.0])
    assert compute_ema(short, 20).ready is False


def test_extended_indicators_wma_cci_roc_williams_donchian_keltner_ichimoku_mfi_ad():
    closes = np.array(REF["closes"], dtype=float)
    highs = closes + 3.0
    lows = closes - 2.5
    vols = np.linspace(1000.0, 5000.0, len(closes))

    wma = compute_wma(closes, 10)
    assert wma.ready
    weights = np.arange(1, 11, dtype=float)
    expected_wma = float(np.sum(closes[-10:] * weights) / np.sum(weights))
    assert abs(wma.latest - expected_wma) < 1e-6

    roc = compute_roc(closes, 10)
    assert roc.ready
    expected_roc = ((closes[-1] - closes[-11]) / closes[-11]) * 100.0
    assert abs(roc.latest - expected_roc) < 1e-6

    wr = compute_williams_r(highs, lows, closes, 14)
    assert wr.ready and -100.0 <= wr.latest <= 0.0

    cci = compute_cci(highs, lows, closes, 20)
    assert cci.ready and isinstance(cci.latest, float)

    dc = compute_donchian(highs, lows, 20)
    assert dc.ready
    assert abs(dc.latest["upper"] - float(np.max(highs[-20:]))) < 1e-6
    assert abs(dc.latest["lower"] - float(np.min(lows[-20:]))) < 1e-6

    kc = compute_keltner(highs, lows, closes, 20, 2.0)
    assert kc.ready and kc.latest["upper"] > kc.latest["middle"] > kc.latest["lower"]

    assert compute_ichimoku(highs, lows, closes).ready is False
    c65 = np.linspace(100.0, 145.0, 65)
    ichi = compute_ichimoku(c65 + 2.0, c65 - 2.0, c65)
    assert ichi.ready and ichi.latest["tenkan"] > 0 and ichi.latest["kijun"] > 0

    mfi = compute_mfi(highs, lows, closes, vols, 14)
    assert mfi.ready and 0.0 <= mfi.latest <= 100.0

    ad = compute_accumulation_distribution(highs, lows, closes, vols)
    assert ad.ready and len(ad.values) == len(closes)
    short = np.array([100.0, 101.0, 102.0])
    assert "requires at least 20" in compute_ema(short, 20).insufficientReason
    assert compute_rsi(short, 14).ready is False
    assert compute_vwap(short, short, short, np.zeros(3)).ready is False
