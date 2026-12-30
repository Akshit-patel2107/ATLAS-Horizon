# Technical Indicators & Quantitative Signals

## Trend & Moving Averages
- **EMA(20) / EMA(50)**: Exponential moving averages weight recent closes more heavily with smoothing factor k = 2 / (N + 1). EMA(20) above EMA(50) indicates short-to-medium trend alignment, subject to whipsaws in range-bound regimes.
- **Supertrend(10, 3.0)**: ATR-banded trailing trend stop; flips bullish/bearish when price closes beyond the adaptive band.
- **ADX(14)**: Measures trend strength (non-directional) from smoothed +DI and -DI; readings above 25 indicate directional expansion, below 20 indicate consolidation.

## Momentum & Volatility
- **RSI(14)**: Wilder-smoothed relative strength index (0–100). Readings above 70 reflect strong momentum (or stretched short-term overbought state); below 30 reflect oversold pressure.
- **MACD(12, 26, 9)**: Difference between 12-period and 26-period EMAs with a 9-period EMA signal line and histogram.
- **Bollinger Bands(20, 2)**: Mean ± 2 population standard deviations; bandwidth contraction often precedes volatility expansion.
- **ATR(14)**: Average True Range captures gap-inclusive daily volatility for position sizing and stop placement.
- **VWAP & OBV**: Volume-weighted average price and On-Balance Volume require valid positive volume; index ticks without volume cannot produce VWAP.
