import csv
import io
from typing import Any


def parse_filing_metrics(raw_text: str) -> dict[str, dict[str, Any]]:
    """
    Parses a CSV (`metric,value,page_ref`) OR line-delimited `Key: Value | p.12` filing excerpt
    into structured line items keyed by canonical metric label. Arithmetic never touches LLM.
    """
    out: dict[str, dict[str, Any]] = {}
    lines = [ln.strip() for ln in raw_text.strip().splitlines() if ln.strip()]
    if not lines:
        return out

    # Detect CSV header with metric/value columns
    if "," in lines[0] and any(h in lines[0].lower() for h in ("metric", "item", "line", "field")):
        reader = csv.DictReader(io.StringIO(raw_text))
        for idx, row in enumerate(reader, start=2):
            key = (row.get("metric") or row.get("item") or row.get("field") or "").strip()
            val_s = (row.get("value") or "").strip().replace(",", "")
            page = (row.get("page") or row.get("page_ref") or f"Row {idx}").strip()
            if not key:
                continue
            try:
                num: float | None = float(val_s.rstrip("%"))
            except ValueError:
                num = None
            out[key] = {"raw": val_s, "numeric": num, "ref": page}
        return out

    for idx, ln in enumerate(lines, start=1):
        ref = f"Line {idx}"
        body = ln
        if "|" in ln:
            body, ref = [p.strip() for p in ln.split("|", 1)]
        if ":" in body:
            key, val_s = [p.strip() for p in body.split(":", 1)]
        else:
            key, val_s = body, "Present"
        try:
            num = float(val_s.replace(",", "").rstrip("%"))
        except ValueError:
            num = None
        out[key] = {"raw": val_s, "numeric": num, "ref": ref}
    return out


def diff_filings(prev_text: str, curr_text: str, prev_label: str = "Previous Filing", curr_label: str = "Current Filing") -> dict:
    """
    Deterministic Filing Changes comparator (Section 2.2).
    Computes exact Added, Removed, and Changed line items & percentage deltas in Python code.
    """
    prev = parse_filing_metrics(prev_text)
    curr = parse_filing_metrics(curr_text)
    added = []
    removed = []
    changed = []

    for k, cv in curr.items():
        if k not in prev:
            added.append({"metric": k, "value": cv["raw"], "ref": cv["ref"]})
        else:
            pv = prev[k]
            if cv["numeric"] is not None and pv["numeric"] is not None:
                delta = cv["numeric"] - pv["numeric"]
                pct = (delta / abs(pv["numeric"])) * 100.0 if pv["numeric"] != 0 else None
                if abs(delta) > 1e-6:
                    changed.append({
                        "metric": k,
                        "previous": pv["raw"],
                        "current": cv["raw"],
                        "delta": round(delta, 4),
                        "pctChange": round(pct, 2) if pct is not None else None,
                        "prevRef": pv["ref"],
                        "currRef": cv["ref"],
                    })
            elif cv["raw"] != pv["raw"]:
                changed.append({
                    "metric": k,
                    "previous": pv["raw"],
                    "current": cv["raw"],
                    "delta": None,
                    "pctChange": None,
                    "prevRef": pv["ref"],
                    "currRef": cv["ref"],
                })

    for k, pv in prev.items():
        if k not in curr:
            removed.append({"metric": k, "previousValue": pv["raw"], "ref": pv["ref"]})

    return {
        "previousLabel": prev_label,
        "currentLabel": curr_label,
        "summary": {"addedCount": len(added), "removedCount": len(removed), "changedCount": len(changed)},
        "added": added,
        "removed": removed,
        "changed": changed,
        "methodology": "Deterministic line-by-line & numeric delta comparison; zero language-model arithmetic.",
    }
