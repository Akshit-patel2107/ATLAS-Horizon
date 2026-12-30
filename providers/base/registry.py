from typing import Optional
from atlas_api.core.config import get_settings
from atlas_providers.base.interface import MarketDataProvider
from atlas_providers.csv.provider import BhavcopyEODProvider
from atlas_providers.synthetic.provider import SyntheticProvider


class ProviderRegistry:
    """
    Entitlement- and mode-aware provider selector.
    In PUBLIC_MODE=true, exchange providers are blocked until licensed.
    """

    def __init__(self):
        self._providers: dict[str, MarketDataProvider] = {
            "bhavcopy": BhavcopyEODProvider(),
            "csv": BhavcopyEODProvider(),
            "synthetic": SyntheticProvider(),
        }

    def get(self, name: Optional[str] = None) -> MarketDataProvider:
        settings = get_settings()
        if settings.public_mode and (name or settings.primary_provider).lower() != "synthetic":
            raise PermissionError("Exchange data is hidden in Public Mode until a commercial licence is configured.")
        key = (name or settings.primary_provider).lower()
        if key not in self._providers:
            raise KeyError(f"Unknown provider '{key}'. Permitted: {list(self._providers.keys())}")
        return self._providers[key]

    def list_names(self) -> list[str]:
        return ["bhavcopy", "synthetic"]


provider_registry = ProviderRegistry()
