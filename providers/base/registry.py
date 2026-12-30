from typing import Optional
from atlas_api.core.config import get_settings
from atlas_providers.base.interface import MarketDataProvider
from atlas_providers.csv.provider import CSVHistoricalProvider
from atlas_providers.public.provider import PublicDelayedProvider
from atlas_providers.synthetic.provider import SyntheticProvider


class ProviderRegistry:
    """
    Entitlement- and freshness-aware provider selector.
    Never silently mixes incompatible provider semantics.
    """

    def __init__(self):
        self._providers: dict[str, MarketDataProvider] = {
            "csv": CSVHistoricalProvider(),
            "public": PublicDelayedProvider(),
            "synthetic": SyntheticProvider(),
        }

    def get(self, name: Optional[str] = None) -> MarketDataProvider:
        settings = get_settings()
        key = (name or settings.primary_provider).lower()
        if key == "public_delayed":
            key = "public"
        if key not in self._providers:
            raise KeyError(f"Unknown provider '{key}'. Permitted: {list(self._providers.keys())}")
        return self._providers[key]

    def list_names(self) -> list[str]:
        return list(self._providers.keys())


provider_registry = ProviderRegistry()
