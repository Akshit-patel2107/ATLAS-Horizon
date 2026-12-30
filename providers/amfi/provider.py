from datetime import datetime, timezone
import httpx


async def fetch_amfi_navs(query: str = "", limit: int = 50) -> dict:
    """
    Official AMFI Daily Mutual Fund NAV feed (https://www.amfiindia.com/spages/NAVAll.txt).
    Returns ISIN-linked NAVs with explicit source and date.
    """
    url = "https://www.amfiindia.com/spages/NAVAll.txt"
    try:
        async with httpx.AsyncClient(timeout=12.0, headers={"User-Agent": "ATLAS-Horizon/1.0"}) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            lines = resp.text.splitlines()
    except Exception as exc:
        return {
            "status": "unavailable",
            "source": "AMFI India (NAVAll.txt)",
            "as_of": None,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "error": str(exc),
            "schemes": [],
        }

    q = query.strip().upper()
    schemes = []
    amc = ""
    for line in lines:
        if ";" not in line:
            if line.strip() and not line.startswith("Open Ended") and not line.startswith("Close Ended"):
                amc = line.strip()
            continue
        parts = line.split(";")
        if len(parts) < 6 or parts[0].strip() == "Scheme Code":
            continue
        code = parts[0].strip()
        isin_growth = parts[1].strip()
        isin_reinv = parts[2].strip()
        name = parts[3].strip()
        nav_str = parts[4].strip()
        date_str = parts[5].strip()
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
        "source": "AMFI India Official Daily NAV (NAVAll.txt)",
        "as_of": schemes[0]["navDate"] if schemes else None,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "schemes": schemes,
    }
