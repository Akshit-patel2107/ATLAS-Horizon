"""
Private-use-only broker adapter boundary.

Per DATA_POLICY.md, retail broker APIs (Zerodha Kite, Upstox, Angel One SmartAPI,
Fyers, Kotak Neo, Groww, Dhan, Shoonya) strictly prohibit data redistribution.
Any adapter instantiated here MUST be scoped to a single authenticated `user_id`
using that user's own encrypted credentials and NEVER cached into shared tables.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class PrivateBrokerPolicy:
    broker_name: str
    redistribution_permitted: bool = False
    requires_static_ip: bool = False
    verdict: str = "APPROVED_FOR_PRIVATE_USE"


SUPPORTED_PRIVATE_BROKERS: dict[str, PrivateBrokerPolicy] = {
    "zerodha": PrivateBrokerPolicy("Zerodha Kite Connect"),
    "upstox": PrivateBrokerPolicy("Upstox API"),
    "angel_one": PrivateBrokerPolicy("Angel One SmartAPI", requires_static_ip=True),
    "fyers": PrivateBrokerPolicy("Fyers API v3"),
    "groww": PrivateBrokerPolicy("Groww Trade API"),
    "kotak_neo": PrivateBrokerPolicy("Kotak Neo Trade API"),
    "dhan": PrivateBrokerPolicy("DhanHQ"),
    "shoonya": PrivateBrokerPolicy("Finvasia Shoonya"),
}
