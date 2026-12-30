import time
from typing import Any, Optional


class AsyncTTLCache:
    """Bounded in-memory TTL cache (ADR-003 replaces single-node Redis)."""

    def __init__(self, max_items: int = 512):
        self._max_items = max_items
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Optional[Any]:
        item = self._store.get(key)
        if item is None:
            return None
        expires_at, val = item
        if time.monotonic() > expires_at:
            self._store.pop(key, None)
            return None
        return val

    def set(self, key: str, value: Any, ttl_seconds: int = 60) -> None:
        if len(self._store) >= self._max_items:
            oldest_key = next(iter(self._store))
            self._store.pop(oldest_key, None)
        self._store[key] = (time.monotonic() + ttl_seconds, value)

    def invalidate(self, prefix: str = "") -> None:
        if not prefix:
            self._store.clear()
        else:
            for k in [k for k in self._store if k.startswith(prefix)]:
                self._store.pop(k, None)


market_cache = AsyncTTLCache()
