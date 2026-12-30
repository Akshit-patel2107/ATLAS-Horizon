# Derivatives, Options Greeks & Strategy Payoffs

## Black-Scholes-Merton Model Assumptions
- Assumes log-normal underlying returns, constant volatility and risk-free rate over option life, European exercise, and frictionless continuous hedging.
- **Delta**: Rate of option price change per ₹1 spot move (Calls: 0 to +1, Puts: −1 to 0).
- **Gamma**: Curvature of delta per ₹1 spot move; peaks near ATM close to expiry.
- **Theta**: Daily time decay (usually negative for long option buyers).
- **Vega**: Option price sensitivity per +1 percentage-point rise in implied volatility.

## Open Interest & Expiry Analytics
- **Put-Call Ratio (PCR OI)**: Total Put OI divided by total Call OI. Useful context for positioning, never a standalone directional guarantee.
- **Max Pain**: Strike price at which total intrinsic payout to option buyers at expiry would be minimized.
- **Payoff Strategies**: Bull Call Spread (defined risk/reward bullish), Bear Put Spread (defined risk/reward bearish), Iron Condor (range-bound theta), Straddle/Strangle (volatility expansion/contraction).
- Theoretical model prices and simulated OI MUST always be distinguished from executable exchange order books.
