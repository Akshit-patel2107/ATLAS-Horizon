# Fundamental Analysis & Portfolio Risk

## Accounting Basis & Ratios
- Always separate **Standalone** and **Consolidated** financial statements; never mix figures across bases.
- **ROE** = Net Profit / Shareholders' Equity; **ROCE** = EBIT / Capital Employed.
- **Debt-to-Equity (D/E)** and **Interest Coverage (EBIT / Interest)** assess balance-sheet resilience.
- **Free Cash Flow (FCF)** = Operating Cash Flow − Capex; **EV/EBITDA** incorporates debt alongside equity market value.

## Portfolio Risk & Backtesting Discipline
- **Position Sizing**: Risk per trade = Capital × Risk%, Quantity = floor(Max Risk / |Entry − Stop Loss|).
- **Herfindahl-Hirschman Index (HHI)**: Sum of squared portfolio weights; HHI > 0.25 indicates high concentration risk.
- **Sharpe & Sortino**: Must state the risk-free rate assumption (e.g., 6.5% Indian T-bill benchmark).
- **Backtest Integrity**: Causal execution requires evaluating signals on bar t close and filling strictly on bar t+1 open with realistic brokerage, STT, and slippage to avoid look-ahead bias.
