import math
from typing import Any
import numpy as np


def _sigmoid(z: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(z, -20.0, 20.0)))


def _fit_logistic(X: np.ndarray, y: np.ndarray, lr: float = 0.25, steps: int = 250, l2: float = 0.05) -> tuple[np.ndarray, float]:
    n, d = X.shape
    w = np.zeros(d, dtype=float)
    b = 0.0
    for _ in range(steps):
        p = _sigmoid(X @ w + b)
        err = p - y
        gw = (X.T @ err) / max(n, 1) + l2 * w
        gb = float(np.mean(err))
        w -= lr * gw
        b -= lr * gb
    return w, b


def _fit_stump_gbr(X: np.ndarray, y: np.ndarray, n_trees: int = 12, lr: float = 0.2) -> list[tuple[int, float, float, float]]:
    """Lightweight deterministic gradient boosted decision-stump ensemble on residuals."""
    p0 = float(np.clip(np.mean(y), 0.05, 0.95))
    f = np.full(len(y), math.log(p0 / (1.0 - p0)), dtype=float)
    stumps: list[tuple[int, float, float, float]] = []
    for _ in range(n_trees):
        probs = _sigmoid(f)
        res = y - probs
        best = (0, 0.0, 0.0, 0.0, float("inf"))
        for col in range(X.shape[1]):
            col_vals = np.unique(np.quantile(X[:, col], [0.25, 0.5, 0.75]))
            for thr in col_vals:
                left = X[:, col] <= thr
                right = ~left
                if not np.any(left) or not np.any(right):
                    continue
                l_val = float(np.mean(res[left]))
                r_val = float(np.mean(res[right]))
                pred = np.where(left, l_val, r_val)
                loss = float(np.mean((res - pred) ** 2))
                if loss < best[4]:
                    best = (col, float(thr), l_val, r_val, loss)
        col, thr, l_val, r_val, _ = best
        step_vec = np.where(X[:, col] <= thr, l_val, r_val)
        f += lr * step_vec
        stumps.append((col, thr, l_val * lr, r_val * lr))
    return stumps


def _predict_stump_gbr(X: np.ndarray, stumps: list[tuple[int, float, float, float]], base_prob: float) -> np.ndarray:
    f = np.full(X.shape[0], math.log(max(0.05, min(0.95, base_prob)) / (1.0 - max(0.05, min(0.95, base_prob)))), dtype=float)
    for col, thr, lv, rv in stumps:
        f += np.where(X[:, col] <= thr, lv, rv)
    return _sigmoid(f)


def run_walk_forward_forecast(
    *,
    instrument_id: str,
    closes: list[float],
    volumes: list[float],
    dates: list[str],
    horizon_days: int = 5,
    cost_bps: float = 18.0,
) -> dict[str, Any]:
    """
    Section 9 Measured Statistical Forecasting Engine:
    - Horizons: 1, 5, or 20 trading sessions.
    - Strictly walk-forward expanding window with purge gap == horizon_days (ZERO leakage).
    - Compares Baselines (Always-Up, 5D Momentum) vs Walk-Forward Logistic & Boosted Stumps.
    - Computes Hit Rate vs Base Rate, Brier Calibration Error, Net Return after costs, and Regime breakdown.
    - Outputs 'No reliable edge' and suppresses active forecast whenever OOS accuracy <= base rate.
    """
    n = len(closes)
    min_required = max(55, 25 + horizon_days * 2)
    if n < min_required:
        return {
            "instrumentId": instrument_id,
            "horizonDays": horizon_days,
            "status": "INSUFFICIENT_DATA",
            "edgePassed": False,
            "forecastSuppressed": True,
            "message": f"No reliable edge — requires at least {min_required} daily bars for purged walk-forward validation; found {n}.",
            "samples": 0,
        }

    c = np.array(closes, dtype=float)
    v = np.array(volumes, dtype=float)

    # Causal feature matrix at bar t using ONLY indices <= t
    feats = []
    targets = []
    fwd_rets = []
    regimes = []
    valid_dates = []

    for t in range(20, n - horizon_days):
        r1 = (c[t] / c[t - 1]) - 1.0
        r5 = (c[t] / c[t - 5]) - 1.0
        r10 = (c[t] / c[t - 10]) - 1.0
        sma20 = float(np.mean(c[t - 19 : t + 1]))
        dist_sma20 = (c[t] / sma20) - 1.0
        vol20 = float(np.std(np.diff(c[t - 20 : t + 1]) / c[t - 20 : t], ddof=0))
        v_avg = float(np.mean(v[t - 19 : t + 1])) or 1.0
        rel_vol = float(v[t] / v_avg) - 1.0
        fwd = (c[t + horizon_days] / c[t]) - 1.0

        feats.append([r1 * 100.0, r5 * 100.0, r10 * 100.0, dist_sma20 * 100.0, vol20 * 100.0, rel_vol])
        targets.append(1.0 if fwd > 0 else 0.0)
        fwd_rets.append(fwd * 100.0)
        regimes.append("ABOVE_SMA20" if c[t] > sma20 else "BELOW_SMA20")
        valid_dates.append(dates[t])

    X = np.array(feats, dtype=float)
    y = np.array(targets, dtype=float)
    rets = np.array(fwd_rets, dtype=float)

    # Standardize using expanding train statistics only, purge gap = horizon_days
    min_train = max(20, len(X) // 2)
    oos_log_preds = []
    oos_gbr_preds = []
    oos_mom_preds = []
    oos_true = []
    oos_rets = []
    oos_regimes = []

    for i in range(min_train, len(X)):
        train_end = i - horizon_days
        if train_end < 15:
            continue
        X_tr_raw, y_tr = X[:train_end], y[:train_end]
        mu = np.mean(X_tr_raw, axis=0)
        sd = np.where(np.std(X_tr_raw, axis=0) > 1e-6, np.std(X_tr_raw, axis=0), 1.0)
        X_tr = (X_tr_raw - mu) / sd
        x_cur = ((X[i : i + 1] - mu) / sd)

        w, b = _fit_logistic(X_tr, y_tr)
        p_log = float(_sigmoid(x_cur @ w + b)[0])

        base_p = float(np.mean(y_tr))
        stumps = _fit_stump_gbr(X_tr, y_tr, n_trees=10, lr=0.2)
        p_gbr = float(_predict_stump_gbr(x_cur, stumps, base_p)[0])

        p_mom = 1.0 if X[i, 1] > 0 else 0.0  # 5D positive momentum baseline

        oos_log_preds.append(p_log)
        oos_gbr_preds.append(p_gbr)
        oos_mom_preds.append(p_mom)
        oos_true.append(y[i])
        oos_rets.append(rets[i])
        oos_regimes.append(regimes[i])

    if len(oos_true) < 10:
        return {
            "instrumentId": instrument_id,
            "horizonDays": horizon_days,
            "status": "INSUFFICIENT_OOS",
            "edgePassed": False,
            "forecastSuppressed": True,
            "message": "No reliable edge — too few purged out-of-sample windows.",
            "samples": len(oos_true),
        }

    yt = np.array(oos_true)
    yr = np.array(oos_rets)
    pl = np.array(oos_log_preds)
    pg = np.array(oos_gbr_preds)

    base_rate = float(np.mean(yt))
    base_always_up_acc = max(base_rate, 1.0 - base_rate)
    mom_acc = float(np.mean((np.array(oos_mom_preds) >= 0.5) == (yt == 1.0)))
    log_acc = float(np.mean((pl >= 0.5) == (yt == 1.0)))
    gbr_acc = float(np.mean((pg >= 0.5) == (yt == 1.0)))

    best_model = "gradient_boosted_stumps" if gbr_acc >= log_acc else "logistic_regression"
    best_probs = pg if best_model == "gradient_boosted_stumps" else pl
    best_acc = max(gbr_acc, log_acc)
    brier = float(np.mean((best_probs - yt) ** 2))

    # Net return after transaction costs for long signals vs passive
    cost_pct = (cost_bps * 2.0) / 100.0
    sig_mask = best_probs >= 0.55
    net_avg_ret = float(np.mean(yr[sig_mask] - cost_pct)) if np.any(sig_mask) else 0.0

    # Strict Edge Gate (Section 9): Must beat both always-up base rate and momentum baseline by >= 1% on >=12 samples
    edge_passed = (best_acc > max(base_always_up_acc, mom_acc) + 0.01) and (len(oos_true) >= 12)

    # Latest point prediction using full data up to bar n-1
    X_all_mu = np.mean(X, axis=0)
    X_all_sd = np.where(np.std(X, axis=0) > 1e-6, np.std(X, axis=0), 1.0)
    w_all, b_all = _fit_logistic((X - X_all_mu) / X_all_sd, y)
    r_last = c[-1]
    latest_feat = np.array([[
        ((c[-1] / c[-2]) - 1.0) * 100.0,
        ((c[-1] / c[-6]) - 1.0) * 100.0,
        ((c[-1] / c[-11]) - 1.0) * 100.0,
        ((c[-1] / float(np.mean(c[-20:]))) - 1.0) * 100.0,
        float(np.std(np.diff(c[-21:]) / c[-21:-1], ddof=0)) * 100.0,
        float(v[-1] / (float(np.mean(v[-20:])) or 1.0)) - 1.0,
    ]])
    cur_prob = float(_sigmoid(((latest_feat - X_all_mu) / X_all_sd) @ w_all + b_all)[0]) if edge_passed else None
    q10 = round(float(np.quantile(yr, 0.1)), 2)
    q90 = round(float(np.quantile(yr, 0.9)), 2)

    by_regime = {}
    for rg in set(oos_regimes):
        idx = np.array([r == rg for r in oos_regimes])
        if np.any(idx):
            by_regime[rg] = {
                "samples": int(np.sum(idx)),
                "hitRatePct": round(float(np.mean((best_probs[idx] >= 0.5) == (yt[idx] == 1.0))) * 100.0, 2),
                "baseRatePct": round(float(np.mean(yt[idx])) * 100.0, 2),
            }

    return {
        "instrumentId": instrument_id,
        "asOfDate": dates[-1],
        "horizonDays": horizon_days,
        "status": "ACTIVE_EDGE" if edge_passed else "NO_RELIABLE_EDGE",
        "edgePassed": edge_passed,
        "forecastSuppressed": not edge_passed,
        "message": (
            f"Model ({best_model}) beat OOS baselines ({best_acc*100:.1f}% vs base {base_always_up_acc*100:.1f}%)."
            if edge_passed
            else f"No reliable edge — OOS hit rate ({best_acc*100:.1f}%) did not beat baselines ({max(base_always_up_acc, mom_acc)*100:.1f}%). Probability suppressed."
        ),
        "samples": len(oos_true),
        "bestModel": best_model,
        "metrics": {
            "baseRateUpPct": round(base_rate * 100.0, 2),
            "alwaysUpBaselineAccPct": round(base_always_up_acc * 100.0, 2),
            "momentumBaselineAccPct": round(mom_acc * 100.0, 2),
            "logisticAccPct": round(log_acc * 100.0, 2),
            "boostedStumpsAccPct": round(gbr_acc * 100.0, 2),
            "brierCalibrationError": round(brier, 4),
            "netAvgSignalReturnPct": round(net_avg_ret, 2),
            "assumedRoundTripCostBps": cost_bps * 2.0,
        },
        "regimeBreakdown": by_regime,
        "latestProbabilityUpPct": round(cur_prob * 100.0, 2) if cur_prob is not None else None,
        "historical80PctRangePct": [q10, q90] if edge_passed else None,
        "referencePrice": round(float(r_last), 2),
        "legalNotice": "Experimental statistical baseline only. Public security forecasts require SEBI RA/IA legal review.",
    }
