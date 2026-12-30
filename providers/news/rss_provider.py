import hashlib
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
import httpx

RSS_FEEDS = [
    ("LiveMint Markets", "https://www.livemint.com/rss/markets"),
    ("RBI Press Releases", "https://www.rbi.org.in/pressreleases_rss.xml"),
]


async def fetch_financial_news(query: str = "", limit: int = 25) -> dict:
    """
    Fetches official/publisher RSS headlines, deduplicates by normalized title hash,
    and returns publisher-attributed items without claiming price causality.
    """
    items: list[dict] = []
    seen_hashes: set[str] = set()
    errors: list[str] = []

    async with httpx.AsyncClient(timeout=10.0, headers={"User-Agent": "ATLAS-Horizon/1.0"}) as client:
        for publisher, url in RSS_FEEDS:
            try:
                resp = await client.get(url)
                resp.raise_for_status()
                root = ET.fromstring(resp.text.lstrip("\ufeff \t\r\n"))
                for item in root.findall(".//item"):
                    title = (item.findtext("title") or "").strip()
                    link = (item.findtext("link") or "").strip()
                    pub_date = (item.findtext("pubDate") or "").strip()
                    desc = (item.findtext("description") or "").strip()
                    if not title:
                        continue
                    dedup = hashlib.sha256(title.lower().encode("utf-8")).hexdigest()[:16]
                    if dedup in seen_hashes:
                        continue
                    seen_hashes.add(dedup)
                    if query and query.lower() not in title.lower() and query.lower() not in desc.lower():
                        continue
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

    return {
        "status": "live" if items else "unavailable",
        "source": "Publisher RSS (LiveMint Markets, RBI Press Releases)",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "items": items[:limit],
        "errors": errors,
    }
