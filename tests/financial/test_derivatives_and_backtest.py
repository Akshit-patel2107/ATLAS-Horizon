import json
from pathlib import Path

from atlas_api.schemas import CandlePayload
from atlas_services.backtesting.engine import generate_causal_signals, run_backtest
from atlas_services.derivatives.engine import (
    black_scholes,
    compute_max_pain,
    evaluate_option_strategy,
    implied_volatility,
)
from atlas_services.portfolio.engine import compute_portfolio_metrics

REF = json.loads((Path(__file__).parent / "reference_vectors" / "indicators_ref.json").read_text(encoding="utf-8"))


def test_black_scholes_and_iv_match_reference():
    b = REF["bs_reference"]
    call = black_scholes(spot=b["spot"], strike=b["strike"], time_years=b["time_years"], rate=b["rate"], vol=b["vol"], option_type="CE")
    put = black_scholes(spot=b["spot"], strike=b["strike"], time_years=b["time_years"], rate=b["rate"], vol=b["vol"], option_type="PE")

    assert abs(call["price"] - b["call_price"]) < 1e-5
    assert abs(put["price"] - b["put_price"]) < 1e-5
    assert abs(call["delta"] - b["call_delta"]) < 1e-5
    assert abs(put["delta"] - b["put_delta"]) < 1e-5
    assert abs(call["gamma"] - b["gamma"]) < 1e-6

    solved_iv = implied_volatility(
        market_price=call["price"], spot=b["spot"], strike=b["strike"], time_years=b["time_years"], rate=b["rate"], option_type="CE"
    )
    assert solved_iv is not None and abs(solved_iv - b["vol"]) < 1e-5


def test_strategy_payoff_and_max_pain():
    strat = evaluate_option_strategy(
        spot=25000.0,
        lot_size=75,
        legs=[
            {"side": "BUY", "optionType": "CE", "strike": 25000, "premium": 200, "qtyLots": 1},
            {"side": "SELL", "optionType": "CE", "strike": 25200, "premium": 110, "qtyLots": 1},
        ],
    )
    # Net debit = 90 * 75 = 6750; max profit = (200 - 90) * 75 = 8250; breakeven = 25090
    assert abs(strat["maxLoss"] - (-6750.0)) < 1.0
    assert abs(strat["maxProfit"] - 8250.0) < 1.0
    assert any(abs(be - 25090.0) < 5.0 for be in strat["breakevens"])

    pain = compute_max_pain(
        [
            {"strike": 24900, "callOi": 100, "putOi": 1000},
            {"strike": 25000, "callOi": 1200, "putOi": 1200},
            {"strike": 25100, "callOi": 1000, "putOi": 100},
        ]
    )
    assert pain == 25000.0


def test_portfolio_metrics():
    res = compute_portfolio_metrics(
        cash_inr=200_000.0,
        holdings=[
            {"instrumentId": "NSE:EQ:RELIANCE", "quantity": 100, "averagePrice": 1000.0, "realisedPnl": 5000.0, "sector": "Energy"},
            {"instrumentId": "NSE:EQ:TCS", "quantity": 40, "averagePrice": 2500.0, "realisedPnl": 0.0, "sector": "IT"},
        ],
        live_prices={"NSE:EQ:RELIANCE": 1200.0, "NSE:EQ:TCS": 2500.0},
        benchmark_return_pct=4.0,
    )
    assert res["investedValue"] == 200_000.0
    assert res["marketValue"] == 220_000.0
    assert res["unrealisedPnl"] == 20_000.0
    assert res["portfolioReturnPct"] == 10.0
    assert res["excessReturnVsBenchmarkPct"] == 6.0


def test_backtest_has_zero_lookahead_bias():
    candles = []
    px = 100.0
    for i in range(120):
        px = px * (1.005 if (i // 15) % 2 == 0 else 0.996)
        candles.append(
            CandlePayload(
                timestamp=f"2026-01-{(i % 28) + 1:02d}T10:00:00+00:00",
                timestampIst=f"2026-01-{(i % 28) + 1:02d}T15:30:00+05:30",
                open=round(px, 2),
                high=round(px * 1.01, 2),
                low=round(px * 0.99, 2),
                close=round(px, 2),
                volume=10000,
            )
        )
    full_sig = generate_causal_signals(candles, "ema_crossover")
    trunc_sig = generate_causal_signals(candles[:90], "ema_crossover")
    assert full_sig[:90] == trunc_sig

    bt = run_backtest(candles=candles, instrument_id="NSE:IDX:NIFTY50", strategy="ema_crossover")
    assert bt["riskFreeRatePct"] == 6.5
    assert len(bt["equityCurve"]) == 120
