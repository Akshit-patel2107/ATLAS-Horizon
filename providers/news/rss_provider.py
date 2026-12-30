import hashlib
import html
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
import httpx

RSS_FEEDS = [
    ("LiveMint Markets", "https://www.livemint.com/rss/markets"),
    ("RBI Press Releases", "https://www.rbi.org.in/pressreleases_rss.xml"),
]

_NEWS_CACHE: dict[str, object] = {"ts": 0.0, "payload": None}


async def fetch_financial_news(query: str = "", limit: int = 25) -> dict:
    """
    Fetches official/publisher RSS headlines, deduplicates by normalized title hash,
    and returns publisher-attributed items without claiming price causality.
    """
    now = time.time()
    cached = _NEWS_CACHE.get("payload")
    if isinstance(cached, dict) and (now - float(_NEWS_CACHE.get("ts") or 0.0)) < 180.0 and cached.get("items"):
        base_items = list(cached["items"])
        if query:
            ql = query.lower()
            base_items = [x for x in base_items if ql in x["title"].lower() or ql in x["summary"].lower()]
        return {**cached, "items": base_items[:limit]}

    items: list[dict] = []
    seen_hashes: set[str] = set()
    errors: list[str] = []

    async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": "ATLAS-Horizon/1.0"}) as client:
        for publisher, url in RSS_FEEDS:
            try:
                resp = await client.get(url)
                resp.raise_for_status()
                root = ET.fromstring(resp.text.lstrip("\ufeff \t\r\n"))
                for item in root.findall(".//item"):
                    title = html.unescape(re.sub(r"<[^>]+>", "", (item.findtext("title") or ""))).strip()
                    link = (item.findtext("link") or "").strip()
                    pub_date = (item.findtext("pubDate") or "").strip()
                    desc = html.unescape(re.sub(r"<[^>]+>", "", (item.findtext("description") or ""))).strip()
                    if not title:
                        continue
                    dedup = hashlib.sha256(title.lower().encode("utf-8")).hexdigest()[:16]
                    if dedup in seen_hashes:
                        continue
                    seen_hashes.add(dedup)
                    items.append(
                        {
                            "id": dedup,
                            "publisher": publisher,
                            "title": title,
                            "summary": desc[:260],
                            "url": link,
                            "publishedAt": pub_date,
                            "causalityDisclaimer": "Publisher headline only; never inferred as direct price cause unless explicitly stated.",
                        }
                    )
            except Exception as exc:
                errors.append(f"{publisher}: {exc}")

    full_payload = {
        "status": "live" if items else "unavailable",
        "source": "Publisher RSS (LiveMint Markets, RBI Press Releases)",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "items": items,
        "errors": errors,
    }
    if items:
        _NEWS_CACHE["ts"] = now
        _NEWS_CACHE["payload"] = full_payload

    filtered = [x for x in items if not query or query.lower() in x["title"].lower() or query.lower() in x["summary"].lower()]
    return {**full_payload, "items": filtered[:limit]}
