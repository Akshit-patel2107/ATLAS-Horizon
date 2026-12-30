def compute_position_size(
    *,
    capital_inr: float,
    risk_per_trade_pct: float,
    entry_price: float,
    stop_loss_price: float,
) -> dict:
    if capital_inr <= 0 or entry_price <= 0 or stop_loss_price <= 0:
        raise ValueError("Capital, entry price, and stop loss must be positive")
    risk_per_share = abs(entry_price - stop_loss_price)
    if risk_per_share <= 0:
        raise ValueError("Entry price and stop loss cannot be identical")
    max_risk_inr = capital_inr * (risk_per_trade_pct / 100.0)
    qty = int(max_risk_inr // risk_per_share)
    position_value = qty * entry_price
    return {
        "capitalInr": round(capital_inr, 2),
        "maxRiskInr": round(max_risk_inr, 2),
        "riskPerShareInr": round(risk_per_share, 2),
        "recommendedQuantity": qty,
        "positionValueInr": round(position_value, 2),
        "capitalAllocationPct": round((position_value / capital_inr) * 100.0, 2),
    }
