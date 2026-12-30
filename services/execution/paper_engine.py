def evaluate_paper_order_fill(
    *,
    side: str,
    order_type: str,
    market_price: float,
    limit_price: float = 0.0,
    stop_price: float = 0.0,
) -> tuple[str, float, str]:
    """
    SIMULATED paper trading fill engine.
    Never represents fills as exchange executions.
    """
    if order_type == "MARKET":
        return "FILLED", round(market_price, 2), "SIMULATED market fill at reference price"
    if order_type == "LIMIT":
        if limit_price <= 0:
            return "REJECTED", 0.0, "Limit price must be positive"
        if (side == "BUY" and market_price <= limit_price) or (side == "SELL" and market_price >= limit_price):
            return "FILLED", round(limit_price, 2), "SIMULATED limit fill"
        return "PENDING", 0.0, "SIMULATED limit order resting"
    if order_type == "STOP_LOSS":
        if stop_price <= 0:
            return "REJECTED", 0.0, "Stop price must be positive"
        if (side == "SELL" and market_price <= stop_price) or (side == "BUY" and market_price >= stop_price):
            return "FILLED", round(market_price, 2), "SIMULATED stop-loss triggered"
        return "PENDING", 0.0, "SIMULATED stop-loss armed"
    return "REJECTED", 0.0, f"Unsupported order type: {order_type}"
