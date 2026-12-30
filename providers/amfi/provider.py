from datetime import datetime, timezone
from pathlib import Path
import time
import httpx

CACHE_PATH = Path(__file__).resolve().parents[2] / "data" / "cache" / "amfi_nav_all.txt"
CACHE_TTL_SEC = 3600


async def fetch_amfi_navs(query: str = "", limit: int = 50) -> dict:
    """
    Official AMFI Daily Mutual Fund NAV feed (https://www.amfiindia.com/spages/NAVAll.txt).
    Caches locally on disk for 1 hour so slow AMFI responses still serve dated records
    explicitly labelled with navDate and stale/cached metadata.
    """
    url = "https://portal.amfiindia.com/spages/NAVAll.txt"
    text_data = ""
    from_cache = False
    net_err = ""

    now_ts = time.time()
    if CACHE_PATH.exists() and (now_ts - CACHE_PATH.stat().st_mtime) < CACHE_TTL_SEC:
        text_data = CACHE_PATH.read_text(encoding="utf-8", errors="ignore")
        from_cache = True
    else:
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers={"User-Agent": "ATLAS-Horizon/1.0"}) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                text_data = resp.text
                if len(text_data) > 5000:
                    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
                    CACHE_PATH.write_text(text_data, encoding="utf-8")
        except Exception as exc:
            net_err = str(exc)
            if CACHE_PATH.exists():
                text_data = CACHE_PATH.read_text(encoding="utf-8", errors="ignore")
                from_cache = True

    if not text_data:
        return {
            "status": "unavailable",
            "dataType": "UNAVAILABLE",
            "source": "AMFI India (NAVAll.txt)",
            "as_of": None,
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
            "error": net_err or "AMFI feed unavailable and no local cache exists.",
            "count": 0,
            "schemes": [],
        }

    lines = text_data.splitlines()
    q = query.strip().upper()
    schemes = []
    amc = ""
    for line in lines:
        if ";" not in line:
            if line.strip() and not line.startswith("Open Ended") and not line.startswith("Close Ended"):
                amc = line.strip()
            continue
        parts = [p.strip() for p in line.split(";")]
        if len(parts) < 6 or parts[0] == "Scheme Code":
            continue
        code = parts[0]
        isin_growth = "" if parts[1] in ("-", "") else parts[1]
        isin_reinv = "" if parts[2] in ("-", "") else parts[2]
        if len(parts) >= 8:
            name = " · ".join(p for p in (parts[3], parts[4], parts[5]) if p)
            nav_str = parts[6]
            date_str = parts[7]
        else:
            name = parts[3]
            nav_str = parts[4]
            date_str = parts[5]
        try:
            nav = float(nav_str)
        except ValueError:
            continue
        if q and q not in name.upper() and q not in isin_growth.upper() and q not in code:
            continue
        schemes.append(
            {
                "schemeCode": code,
                "isin": isin_growth or isin_reinv or None,
                "schemeName": name,
                "amc": amc,
                "nav": nav,
                "navDate": date_str,
            }
        )
        if len(schemes) >= limit:
            break

    return {
        "status": "eod",
        "dataType": "EOD",
        "cached": from_cache,
        "staleNote": f"Served from local cache (upstream error: {net_err})" if (from_cache and net_err) else None,
        "source": "AMFI India Official Daily NAV (NAVAll.txt)",
        "as_of": schemes[0]["navDate"] if schemes else None,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(schemes),
        "schemes": schemes,
    }
