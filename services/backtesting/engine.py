import math
from typing import Literal
import numpy as np

from atlas_api.schemas import CandlePayload
from atlas_services.backtesting.costs import STATUTORY_COST_SCHEDULE
from atlas_services.indicators.engine import compute_ema, compute_rsi


def generate_causal_signals(
    candles: list[CandlePayload],
    strategy: Literal["ema_crossover", "rsi_mean_reversion", "breakout_20"] = "ema_crossover",
) -> list[int]:
    """
    Strictly causal signal generator: signal[i] uses ONLY candles[0..i] (inclusive).
    Returns array of desired position at close of bar i: +1 (LONG) or 0 (FLAT).
    """
    n = len(candles)
    closes = np.array([c.close for c in candles], dtype=float)
    signals = [0] * n

    if strategy == "ema_crossover":
        if n < 50:
            return signals
        e20 = compute_ema(closes, 20).values
        e50 = compute_ema(closes, 50).values
        for i in range(n):
            if e20[i] is not None and e50[i] is not None:
                signals[i] = 1 if e20[i] > e50[i] else 0
    elif strategy == "rsi_mean_reversion":
        if n < 15:
            return signals
        rsi = compute_rsi(closes, 14).values
        pos = 0
        for i in range(n):
            r = rsi[i]
            if r is not None:
                if pos == 0 and r < 35.0:
                    pos = 1
                elif pos == 1 and r > 65.0:
                    pos = 0
            signals[i] = pos
    elif strategy == "breakout_20":
        for i in range(20, n):
            prev_high = max(c.high for c in candles[i - 20 : i])
            prev_low = min(c.low for c in candles[i - 10 : i])
            prev_pos = signals[i - 1]
            if prev_pos == 0 and candles[i].close > prev_high:
                signals[i] = 1
            elif prev_pos == 1 and candles[i].close < prev_low:
                signals[i] = 0
            else:
                signals[i] = prev_pos
    return signals


def run_backtest(
    *,
    candles: list[CandlePayload],
    instrument_id: str,
    timeframe: str = "1d",
    data_source: str = "NSE/BSE Official EOD Bhavcopy",
    data_type: str = "EOD",
    strategy: Literal["ema_crossover", "rsi_mean_reversion", "breakout_20"] = "ema_crossover",
    initial_capital: float = 1_000_000.0,
    transaction_cost_bps: float | None = None,
    slippage_bps: float | None = None,
    risk_free_rate_pct: float = 6.5,
) -> dict:
    """
    Causal bar-by-bar backtest engine.
    - Signal at bar i close executes strictly at bar i+1 open (zero look-ahead bias).
    - Uses dated Indian statutory cost schedule (STT, exchange, SEBI, stamp duty, GST) + slippage.
    """
    if len(candles) < 30:
        raise ValueError("Backtest requires at least 30 bars")

    eff_slip = STATUTORY_COST_SCHEDULE.default_slippage_bps if slippage_bps is None else slippage_bps
    round_trip_bps = (
        (transaction_cost_bps * 2.0 + eff_slip * 2.0)
        if transaction_cost_bps is not None
        else STATUTORY_COST_SCHEDULE.total_round_trip_bps(eff_slip)
    )
    signals = generate_causal_signals(candles, strategy)
    cost_rate = (round_trip_bps / 2.0) / 10000.0

    cash = initial_capital
    qty = 0.0
    in_trade = False
    entry_price = 0.0
    entry_idx = 0
    trades = []
    equity_curve = []
    peak_eq = initial_capital
    max_dd = 0.0
    daily_returns = []
    prev_eq = initial_capital

    for i in range(len(candles)):
        # Execute yesterday's signal at today's open
        if i > 0:
            desired = signals[i - 1]
            px_open = candles[i].open
            if desired == 1 and not in_trade:
                fill_px = px_open * (1.0 + cost_rate)
                qty = cash / fill_px
                cash = 0.0
                entry_price = fill_px
                entry_idx = i
                in_trade = True
            elif desired == 0 and in_trade:
                fill_px = px_open * (1.0 - cost_rate)
                cash = qty * fill_px
                ret_pct = ((fill_px / entry_price) - 1.0) * 100.0
                trades.append(
                    {
                        "entryTime": candles[entry_idx].timestamp,
                        "exitTime": candles[i].timestamp,
                        "side": "LONG",
                        "entryPrice": round(entry_price, 2),
                        "exitPrice": round(fill_px, 2),
                        "returnPct": round(ret_pct, 2),
                        "holdingBars": i - entry_idx,
                    }
                )
                qty = 0.0
                in_trade = False

        mtm_eq = cash + (qty * candles[i].close if in_trade else 0.0)
        peak_eq = max(peak_eq, mtm_eq)
        dd_pct = ((mtm_eq - peak_eq) / peak_eq) * 100.0 if peak_eq > 0 else 0.0
        max_dd = min(max_dd, dd_pct)
        if prev_eq > 0:
            daily_returns.append((mtm_eq - prev_eq) / prev_eq)
        prev_eq = mtm_eq
        equity_curve.append(
            {
                "timestamp": candles[i].timestamp,
                "equity": round(mtm_eq, 2),
                "drawdownPct": round(dd_pct, 2),
            }
        )

    final_eq = equity_curve[-1]["equity"]
    total_ret_pct = ((final_eq / initial_capital) - 1.0) * 100.0
    years = max(len(candles) / 252.0, 1.0 / 252.0)
    cagr_pct = (((final_eq / initial_capital) ** (1.0 / years)) - 1.0) * 100.0

    rets_arr = np.array(daily_returns, dtype=float)
    rf_daily = (risk_free_rate_pct / 100.0) / 252.0
    excess = rets_arr - rf_daily
    std = float(np.std(excess, ddof=1)) if len(excess) > 1 else 0.0
    sharpe = (float(np.mean(excess)) / std) * math.sqrt(252.0) if std > 0 else 0.0
    downside = excess[excess < 0]
    down_std = float(np.std(downside, ddof=1)) if len(downside) > 1 else 0.0
    sortino = (float(np.mean(excess)) / down_std) * math.sqrt(252.0) if down_std > 0 else 0.0

    wins = [t["returnPct"] for t in trades if t["returnPct"] > 0]
    losses = [abs(t["returnPct"]) for t in trades if t["returnPct"] <= 0]
    win_rate = (len(wins) / len(trades) * 100.0) if trades else 0.0
    profit_factor = (sum(wins) / sum(losses)) if losses and sum(losses) > 0 else (sum(wins) if wins else 0.0)
    avg_trade = (sum(t["returnPct"] for t in trades) / len(trades)) if trades else 0.0
    avg_bars = (sum(t["holdingBars"] for t in trades) / len(trades)) if trades else 0.0

    return {
        "strategyName": strategy,
        "instrumentId": instrument_id,
        "timeframe": timeframe,
        "dataSource": data_source,
        "dataType": data_type,
        "executionModel": "Causal signal on bar t close -> fill on bar t+1 open (no look-ahead)",
        "costScheduleEffective": STATUTORY_COST_SCHEDULE.effective_date,
        "survivorshipNote": "Backtest runs on available surviving series only; verify delisted symbols before long-horizon conclusions.",
        "riskFreeRatePct": risk_free_rate_pct,
        "transactionCostBps": round(round_trip_bps / 2.0 - eff_slip, 2),
        "slippageBps": eff_slip,
        "metrics": {
            "totalReturnPct": round(total_ret_pct, 2),
            "cagrPct": round(cagr_pct, 2),
            "maxDrawdownPct": round(abs(max_dd), 2),
            "winRatePct": round(win_rate, 2),
            "profitFactor": round(profit_factor, 2),
            "sharpeRatio": round(sharpe, 2),
            "sortinoRatio": round(sortino, 2),
            "totalTrades": len(trades),
            "avgTradePct": round(avg_trade, 2),
            "avgHoldingBars": round(avg_bars, 1),
        },
        "equityCurve": equity_curve,
        "trades": trades,
    }
