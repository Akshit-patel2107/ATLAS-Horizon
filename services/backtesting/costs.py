"""
Dated Indian Statutory Equity Trading Cost Schedule (Personal Mode Backtest & Paper Desk).
Rates are documented and versioned here — never silently omitted.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class IndianCostSchedule:
    effective_date: str = "2024-10-01"
    brokerage_bps: float = 0.0         # ₹0 equity delivery / capped ₹20 flat on intraday
    stt_delivery_bps: float = 10.0     # 0.1% STT on equity delivery buy & sell
    exchange_txn_bps: float = 0.297    # NSE CM ~0.00297%
    sebi_fee_bps: float = 0.01         # ₹10 per crore (0.0001%)
    stamp_duty_buy_bps: float = 1.5    # 0.015% on delivery buy side
    gst_pct_on_fees: float = 18.0      # 18% GST on brokerage + exchange + SEBI fees
    default_slippage_bps: float = 5.0  # 0.05% execution slippage assumption

    def total_round_trip_bps(self, custom_slippage_bps: float | None = None) -> float:
        slip = self.default_slippage_bps if custom_slippage_bps is None else custom_slippage_bps
        fee_base = self.brokerage_bps * 2 + self.exchange_txn_bps * 2 + self.sebi_fee_bps * 2
        gst = fee_base * (self.gst_pct_on_fees / 100.0)
        stt = self.stt_delivery_bps * 2
        stamp = self.stamp_duty_buy_bps
        return round(fee_base + gst + stt + stamp + slip * 2, 4)


STATUTORY_COST_SCHEDULE = IndianCostSchedule()
