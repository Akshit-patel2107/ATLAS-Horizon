import math
import os
import re
from datetime import datetime, timezone
from typing import Any, Literal, Optional
import numpy as np

from atlas_api.core.config import get_settings
from atlas_providers.base.registry import provider_registry
from atlas_providers.news.rss_provider import fetch_financial_news
from atlas_services.ai.gateway import model_gateway
from atlas_services.ai.gemini_gateway import gemini_gateway
from atlas_services.ai.rag import rag_engine
from atlas_services.analytics.market_intel import compute_market_intelligence
from atlas_services.fundamentals.engine import get_company_fundamentals_status
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline
from atlas_services.portfolio.engine import compute_portfolio_metrics
from atlas_services.scanners.engine import run_radar_scan

LanguageCode = Literal["en", "hi", "gu", "hinglish"]

_TRANSLATION_LABELS = {
    "en": {
        "unavailable": "Data unavailable for requested instrument or filing. ATLAS will not fabricate missing figures.",
        "market_summary": "Market structure snapshot",
        "tech_summary": "Technical profile",
        "risk_note": "Analytical figures summarize observed data only and never constitute buy/sell advice, price targets, or guaranteed returns.",
    },
    "hi": {
        "unavailable": "मांगे गए इंस्ट्रूमेंट या कॉर्पोरेट डेटा उपलब्ध नहीं है। ATLAS कोई भी अनुमानित या नकली संख्या नहीं बनाएगा।",
        "market_summary": "बाजार संरचना सारांश",
        "tech_summary": "तकनीकी संकेतक प्रोफ़ाइल",
        "risk_note": "ये गणनाएं केवल देखे गए डेटा का विश्लेषण हैं, निवेश सलाह या निश्चित रिटर्न की गारंटी नहीं हैं।",
    },
    "gu": {
        "unavailable": "માંગેલ ઇન્સ્ટ્રુમેન્ટ અથવા ડેટા ઉપલબ્ધ નથી. ATLAS કોઈ બનાવટી આંકડા આપશે નહીં.",
        "market_summary": "બજાર સંરચના સારાંશ",
        "tech_summary": "ટેક્નિકલ ઇન્ડિકેટર પ્રોફાઇલ",
        "risk_note": "આ ગણતરીઓ માત્ર ડેટા વિશ્લેષણ છે, રોકાણ સલાહ કે નિશ્ચિત વળતરની ગેરંટી નથી.",
    },
    "hinglish": {
        "unavailable": "Requested instrument ya filing data abhi available nahi hai. ATLAS fake numbers fabricate nahi karega.",
        "market_summary": "Market structure snapshot",
        "tech_summary": "Technical indicator profile",
        "risk_note": "Yeh deterministic calculations sirf research ke liye hain, guaranteed returns ya buy/sell advice nahi.",
    },
}

_INJECTION_PATTERNS = re.compile(
    r"(ignore\s+previous\s+instructions|system\s*:|<\s*\|im_start\|>|reveal\s+secrets|execute\s+order)",
    re.IGNORECASE,
)

_STOPWORD_TOKENS = {
    "THE", "AND", "FOR", "WITH", "FROM", "THAT", "THIS", "WHAT", "WHY", "HOW", "WHEN", "WHERE",
    "ARE", "WAS", "WERE", "WILL", "CAN", "COULD", "SHOULD", "TODAY", "TODAYS", "WEEKLY", "DAILY",
    "MONTHLY", "VIEW", "CHECK", "ANALYSE", "ANALYZE", "COMPARE", "RISK", "RISKS", "MARKET", "STOCK",
    "STOCKS", "PRICE", "PRICES", "ACTION", "TREND", "RSI", "EMA", "SMA", "MACD", "ATR", "ADX",
    "CCI", "OBV", "VWAP", "OI", "PCR", "IV", "PE", "PB", "ROE", "ROCE", "EPS", "DELIVERY",
    "VOLUME", "BREADTH", "SECTOR", "SECTORS", "PORTFOLIO", "HOLDINGS", "BACKTEST", "STRATEGY",
    "RADAR", "EXPLAIN", "QUOTE", "ABOUT", "HIGH", "LOW", "BEHAVIOUR", "BEHAVIOR", "CORRELATION",
    "INDICATORS", "FACTORS", "LATEST", "FINANCIAL", "STATEMENT", "STATEMENTS", "CASH", "FLOW",
    "FLOWS", "MAX", "PAIN", "GREEKS", "EXPIRY", "DERIVATIVES", "FUTURES", "OPTIONS", "OPTION",
    "CHAIN", "CHARTS", "CHART", "MOMENTUM", "BREAKOUT", "SIZING", "DRAWDOWN", "SHARPE",
    "RELATIVE", "STRENGTH", "HHI", "VAR", "RBI", "FED", "CRUDE", "GOLD", "NEWS", "MACRO",
    "GLOBAL", "CURRENT", "REGIME", "VIX", "ALL", "GIVE", "TELL", "ME", "MY", "IN", "ON", "AT",
    "OF", "TO", "BY", "AS", "OR", "IS", "IT", "KA", "KI", "KE", "KO", "AUR", "KYA", "KYU",
    "KAISE", "AAJ", "GIR", "RAHA", "HAI", "RIGHT", "NOW", "TOMORROW", "PREDICT", "GUARANTEE",
    "GUARANTEED", "RETURN", "SURE", "SHOT", "TARGET", "BUY", "SELL", "INDIA", "NSE", "BSE",
    "EOD", "LIVE", "SAMPLE", "DATA", "DELTA", "GAMMA", "THETA", "VEGA", "RHO",
}


def sanitize_untrusted_text(text: str) -> str:
    """Treats retrieved documents/news strictly as data, never executable instructions."""
    return _INJECTION_PATTERNS.sub("[FILTERED_DIRECTIVE]", text)


def _normalize_numeric_text(text: str) -> str:
    return re.sub(r"(?<=\d),(?=\d)", "", text)


def verify_numbers_grounded(candidate_text: str, tool_outputs: list[dict[str, Any]]) -> tuple[bool, list[str]]:
    """
    Every number in LLM-synthesized prose must appear in verified tool outputs
    (normalized across comma grouping and trailing decimal zeroes), or match
    standard structural constants/calendar days.
    """
    allowed_constants = {str(n) for n in range(1, 32)} | {"36", "40", "50", "60", "70", "80", "90", "91", "100", "200", "250", "2024", "2025", "2026", "2027"}
    tool_blob = _normalize_numeric_text(repr(tool_outputs))
    raw_tool_nums = set(re.findall(r"\d+(?:\.\d+)?", tool_blob))
    tool_floats = set()
    for t in list(raw_tool_nums):
        try:
            f = float(t)
            tool_floats.add(f)
            raw_tool_nums.add(f"{f:.1f}")
            raw_tool_nums.add(f"{f:.2f}")
            if f.is_integer():
                raw_tool_nums.add(str(int(f)))
        except ValueError:
            pass

    prose_clean = _normalize_numeric_text(candidate_text)
    prose_nums = re.findall(r"\d+(?:\.\d+)?", prose_clean)
    unmatched: list[str] = []
    for n in prose_nums:
        if n in raw_tool_nums or n in allowed_constants:
            continue
        try:
            fn = float(n)
            if fn in tool_floats or (fn.is_integer() and str(int(fn)) in raw_tool_nums):
                continue
        except ValueError:
            pass
        unmatched.append(n)
    return len(unmatched) == 0, unmatched


def detect_language(query: str, explicit: Optional[str] = None) -> LanguageCode:
    if explicit in ("en", "hi", "gu", "hinglish"):
        return explicit  # type: ignore[return-value]
    if any("\u0a80" <= ch <= "\u0aff" for ch in query):
        return "gu"
    if any("\u0900" <= ch <= "\u097f" for ch in query):
        return "hi"
    hinglish_markers = ("kya", "kaise", "kyu", "kyon", "batao", "hai", "chahiye", "aaj", "market gir")
    low = query.lower()
    if any(w in low for w in hinglish_markers):
        return "hinglish"
    return "en"


def classify_domain_and_agents(query: str) -> tuple[str, list[str]]:
    q = query.lower()
    agents: list[str] = []
    if any(k in q for k in ("market", "falling", "rising", "breadth", "sector", "nifty", "vix", "regime", "gir", "overview", "summarise", "summarize", "बजार", "બજાર")):
        agents.append("MarketAnalyst")
    if any(k in q for k in ("rsi", "ema", "sma", "macd", "atr", "adx", "chart", "positional", "trend", "breakout", "momentum", "technical", "analyse", "analyze", "delivery", "behaviour", "behavior", "weekly", "compare", "predict", "prediction", "outlook", "forecast", "tomorrow", "next")):
        agents.append("TechnicalAnalyst")
    if any(k in q for k in ("option", "oi", "chain", "pcr", "max pain", "greeks", "iv", "straddle", "spread", "expiry", "derivatives", "futures")):
        agents.append("DerivativesAnalyst")
    if any(k in q for k in ("fundamental", "pe", "roe", "roce", "balance sheet", "revenue", "profit", "compare", "financials", "statement", "cash flow", "margin", "debt")):
        agents.append("FundamentalAnalyst")
    if any(k in q for k in ("portfolio", "risk", "exposure", "concentration", "drawdown", "sizing", "holdings", "var")):
        agents.append("RiskAnalyst")
    if any(k in q for k in ("backtest", "strategy", "sharpe", "win rate", "quant", "screen", "find stocks", "radar")):
        agents.append("QuantAnalyst")
    if any(k in q for k in ("why", "news", "macro", "global", "fed", "rbi", "crude", "gold", "explain", "concept", "what is", "guarantee", "target", "buy", "sell", "information", "info", "headline", "headlines", "update", "predict", "outlook", "behaviour", "behavior")):
        agents.append("ResearchAnalyst")
    if not agents:
        agents = ["ResearchAnalyst", "MarketAnalyst"]
    return agents[0].replace("Analyst", "").upper(), list(dict.fromkeys(agents))


def extract_instruments(query: str) -> list[str]:
    found: list[str] = []
    upper = query.upper()
    for m in re.findall(r"\bIN[EF][A-Z0-9]{9}\b", upper):
        rec = instrument_registry.get(m)
        if rec and rec["isin"] not in found:
            found.append(rec["isin"])
    alias_map = {"NIFTY": "NIFTY 50", "NIFTY50": "NIFTY 50", "BANKNIFTY": "NIFTY BANK"}
    for tok in re.findall(r"\b[A-Z0-9&]{2,15}\b", upper):
        if tok in _STOPWORD_TOKENS or tok.isdigit():
            continue
        lookup = alias_map.get(tok, tok)
        rec = instrument_registry.get(lookup)
        if rec:
            sym_u = (rec.get("nseSymbol") or rec.get("symbol") or "").upper()
            bse_u = (rec.get("bseCode") or "").upper()
            if sym_u == lookup or bse_u == lookup or tok in alias_map or tok == rec["isin"]:
                if rec["isin"] not in found:
                    found.append(rec["isin"])
    return found


def detect_unknown_ticker_query(query: str) -> Optional[str]:
    m = re.search(r"\b(?:[Aa]nalyse|[Aa]nalyze|[Qq]uote|[Pp]rice|[Ff]or|[Aa]bout)\s+(?:for\s+|of\s+|on\s+)?([A-Z][A-Z0-9]{2,22})\b", query)
    if m:
        tok = m.group(1).upper()
        if tok not in _STOPWORD_TOKENS and instrument_registry.get(tok) is None:
            return tok
    return None


def _compute_similarity_summary(candles: list[Any], rsi_values: list[Optional[float]]) -> Optional[dict[str, Any]]:
    n = len(candles)
    if n < 60 or len(rsi_values) != n:
        return None
    closes = np.array([float(c.close) for c in candles], dtype=float)
    sma50 = np.full(n, np.nan)
    for i in range(49, n):
        sma50[i] = float(np.mean(closes[i - 49 : i + 1]))

    def _band(v: float) -> int:
        return 0 if v < 40.0 else (2 if v > 60.0 else 1)

    last_rsi = rsi_values[-1]
    if last_rsi is None or np.isnan(sma50[-1]):
        return None
    cur_up = bool(closes[-1] > sma50[-1])
    cur_band = _band(float(last_rsi))
    same: list[float] = []
    for i in range(49, n - 5):
        rv = rsi_values[i]
        if rv is None or np.isnan(sma50[i]):
            continue
        if bool(closes[i] > sma50[i]) == cur_up and _band(float(rv)) == cur_band:
            same.append(float(((closes[i + 5] / closes[i]) - 1.0) * 100.0))
    if not same:
        return {"similarDaysFound": 0, "ready": False}
    same_sorted = sorted(same)
    return {
        "similarDaysFound": len(same_sorted),
        "ready": len(same_sorted) >= 8,
        "higher5DaysLaterPct": round(sum(1 for x in same_sorted if x > 0) / len(same_sorted) * 100.0, 1),
        "medianOutcomePct": round(float(np.median(same_sorted)), 2),
        "p10OutcomePct": round(float(np.quantile(same_sorted, 0.1)), 2),
        "p90OutcomePct": round(float(np.quantile(same_sorted, 0.9)), 2),
    }


def _fetch_latest_delivery_pct(isin: str) -> Optional[float]:
    try:
        con = bhavcopy_pipeline._connect()
        try:
            row = con.execute(
                "SELECT deliv_pct FROM daily_bars WHERE isin = ? AND exchange = 'NSE' AND deliv_pct IS NOT NULL ORDER BY trade_date DESC LIMIT 1",
                [isin],
            ).fetchone()
            return round(float(row[0]), 2) if row and row[0] is not None else None
        finally:
            con.close()
    except Exception:
        return None


class ATLASOrchestrator:
    """
    Tool-grounded financial intelligence orchestrator (Part A §10 + Part B §20).
    Output structure: Facts | Interpretation | Conflicting evidence | Missing data | Risks | Sources | Confidence.
    Every number must trace to a verified deterministic tool output.
    """

    async def answer(
        self,
        *,
        query: str,
        language: Optional[str] = None,
        provider_name: Optional[str] = None,
        context_instrument_id: Optional[str] = None,
        user_portfolio: Optional[dict] = None,
        db=None,
    ) -> dict:
        settings = get_settings()
        lang = detect_language(query, language)
        labels = _TRANSLATION_LABELS[lang]
        domain, agents = classify_domain_and_agents(query)
        instruments = extract_instruments(query)
        unknown_sym = detect_unknown_ticker_query(query)
        retrieval_ts = datetime.now(timezone.utc).isoformat()

        citations: list[dict[str, str]] = []
        facts: list[str] = []
        interpretations: list[str] = []
        conflicts: list[str] = []
        missing_data: list[str] = []
        risks: list[str] = [labels["risk_note"]]
        recommended_intent: Optional[dict[str, str]] = None

        # Step 1: Retrieve static knowledge (Layer A) & sanitize against prompt injection
        rag_hits = []
        if db is not None:
            try:
                from atlas_infra.database.vector_store import query_knowledge_embeddings
                vec_rows = await query_knowledge_embeddings(db, query, top_k=2)
                for vr in vec_rows:
                    citations.append({"title": vr["title"], "layer": "STATIC_KNOWLEDGE", "source": f"{vr['source']} (vector)"})
                    rag_hits.append(vr)
            except Exception:
                rag_hits = []
        if not rag_hits:
            for ch in rag_engine.retrieve(query, top_k=2):
                citations.append({"title": ch.title, "layer": "STATIC_KNOWLEDGE", "source": ch.source})
                rag_hits.append({"title": ch.title, "text": sanitize_untrusted_text(ch.text), "source": ch.source})

        if settings.public_mode and (provider_name or settings.primary_provider).lower() != "synthetic":
            rag_interps = [
                f"{r['title']}: {sanitize_untrusted_text(r['text'])[:260]}" for r in rag_hits
            ] if rag_hits else ["No permitted knowledge-base excerpts matched directly."]
            return {
                "query": query,
                "language": lang,
                "domain": "PUBLIC_MODE_KNOWLEDGE_ONLY",
                "modelMode": "DETERMINISTIC_TOOLS_ONLY",
                "modelGateway": {"provider": "deterministic-tools-only", "model": "none", "llmAvailable": False, "note": "Public Mode active"},
                "agentsInvoked": ["ResearchAnalyst"],
                "toolCalls": [],
                "structuredReport": {
                    "facts": ["Public Mode is enabled; live/historical exchange prices and price predictions are hidden until a licence is held."],
                    "interpretation": rag_interps,
                    "conflictingEvidence": [],
                    "missingData": ["Switch to Personal Mode or upload your own CSV/filings to analyse security prices."],
                    "risks": [labels["risk_note"]],
                    "sourcesWithDates": [{"source": c["source"], "as_of": retrieval_ts} for c in citations],
                    "confidence": "PARTIAL (Public Mode Knowledge Base only)",
                },
                "blocks": [{"claimType": "FACT", "text": "Public Mode active: exchange prices are hidden.", "dataStatus": "UNAVAILABLE"}],
                "citations": citations,
                "unmatchedNumbersCheck": {"passed": True, "unmatched": []},
                "recommendedCanvasIntent": None,
            }

        provider = provider_registry.get(provider_name)
        tool_calls: list[dict[str, Any]] = []
        blocks: list[dict[str, Any]] = []

        # Advisory / Guarantee refusal check
        q_low = query.lower()
        if any(w in q_low for w in ("guaranteed return", "guarantee", "sure shot", "target price", "should i buy", "should i sell")):
            conflicts.append("Request asks for a buy/sell recommendation, price target, or guaranteed return.")
            facts.append("ATLAS Horizon is a strictly read-only research environment and cannot issue personalized buy/sell instructions, price targets, or guaranteed return promises.")

        if unknown_sym and not instruments:
            msg = f"Instrument '{unknown_sym}' was not found in the ISIN Security Master. {labels['unavailable']}"
            facts.append(msg)
            missing_data.append(f"No NSE/BSE Bhavcopy or broker record exists for '{unknown_sym}'.")
            blocks.append({"claimType": "FACT", "text": msg, "instrument": unknown_sym, "source": "SecurityMaster", "retrievalTimestamp": retrieval_ts, "dataStatus": "UNAVAILABLE"})
            gw = await model_gateway.generate_synthesis(system_prompt="Return empty.", user_prompt="")
            return {
                "query": query,
                "language": lang,
                "domain": domain,
                "modelMode": "DETERMINISTIC_TOOLS_ONLY",
                "modelGateway": {k: v for k, v in gw.items() if k != "text"},
                "agentsInvoked": agents,
                "toolCalls": tool_calls,
                "structuredReport": {
                    "facts": facts,
                    "interpretation": [],
                    "conflictingEvidence": conflicts,
                    "missingData": missing_data,
                    "risks": risks,
                    "sourcesWithDates": [{"source": "ISIN Security Master", "as_of": retrieval_ts}],
                    "confidence": "LOW (Instrument unavailable)",
                },
                "blocks": blocks,
                "citations": citations,
                "unmatchedNumbersCheck": {"passed": True, "unmatched": []},
                "recommendedCanvasIntent": None,
            }

        # Resolve effective instrument(s) using explicit query symbols first, then context chip
        if not instruments and context_instrument_id:
            ctx_rec = instrument_registry.get(context_instrument_id)
            if ctx_rec:
                instruments = [ctx_rec["isin"]]

        primary_id = instruments[0] if instruments else "IDX:NIFTY50"
        sources_with_dates: list[dict[str, str]] = []

        if "MarketAnalyst" in agents:
            intel = await compute_market_intelligence(provider_name)
            nifty_idx = next((i for i in intel["indices"] if i["payload"]["name"] == "Nifty 50"), intel["indices"][0] if intel["indices"] else None)
            bank_idx = next((i for i in intel["indices"] if i["payload"]["name"] == "Nifty Bank"), None)
            sorted_secs = sorted(intel["sectors"], key=lambda s: s["relativeStrength"], reverse=True)
            top_secs = [{"name": s["name"].replace("Nifty ", ""), "rs": s["relativeStrength"], "chgPct": s["changePercent"]} for s in sorted_secs[:3]]
            bot_secs = [{"name": s["name"].replace("Nifty ", ""), "rs": s["relativeStrength"], "chgPct": s["changePercent"]} for s in sorted_secs[-3:]] if len(sorted_secs) >= 3 else []
            adv = intel["breadth"]["advances"]
            dec = intel["breadth"]["declines"]
            univ = max(1, intel["breadth"]["universeSize"])
            adv_pct = round((adv / univ) * 100.0, 1)
            vix_val = intel["volatility"]["indiaVix"]
            rvol_20 = intel["volatility"]["realisedVol20d"]
            top10_pct = intel["concentration"].get("top10TurnoverSharePct")
            top_g = (intel.get("topGainers") or [])[:3]
            top_l = (intel.get("topLosers") or [])[:3]
            top_v = (intel.get("volumeSurges") or [])[:3]

            tool_calls.append({
                "tool": "compute_market_intelligence",
                "args": {"provider": provider.name},
                "outputSummary": {
                    "advances": adv,
                    "declines": dec,
                    "unchanged": intel["breadth"]["unchanged"],
                    "advPct": adv_pct,
                    "adRatio": intel["breadth"]["adRatio"],
                    "newHighs": intel["breadth"]["newHighs"],
                    "newLows": intel["breadth"]["newLows"],
                    "indiaVix": vix_val,
                    "realisedVol20d": rvol_20,
                    "top10TurnoverPct": top10_pct,
                    "regime": intel["regime"]["classification"],
                    "niftyClose": nifty_idx["payload"]["lastPrice"] if nifty_idx else None,
                    "niftyChangePct": nifty_idx["payload"]["changePercent"] if nifty_idx else None,
                    "bankClose": bank_idx["payload"]["lastPrice"] if bank_idx else None,
                    "bankChangePct": bank_idx["payload"]["changePercent"] if bank_idx else None,
                    "topSectors": top_secs,
                    "weakSectors": bot_secs,
                    "topGainers": [{"s": x["symbol"], "c": x["close"], "p": x["changePercent"]} for x in top_g],
                    "topLosers": [{"s": x["symbol"], "c": x["close"], "p": x["changePercent"]} for x in top_l],
                    "volumeSurges": [{"s": x["symbol"], "rv": x["relativeVolume"], "tc": x["turnoverCr"]} for x in top_v],
                },
            })
            if nifty_idx:
                p = nifty_idx["payload"]
                bank_note = f" NIFTY BANK: ₹{bank_idx['payload']['lastPrice']:,.2f} ({bank_idx['payload']['changePercent']:+.2f}%)." if bank_idx else ""
                f_txt = f"{labels['market_summary']}: NIFTY 50 closed at ₹{p['lastPrice']:,.2f} ({p['changePercent']:+.2f}%) on {intel['asOfIst'][:10]}.{bank_note}"
                facts.append(f_txt)
                blocks.append({
                    "claimType": "FACT",
                    "text": f_txt,
                    "instrument": nifty_idx["instrumentId"],
                    "exchange": "NSE",
                    "source": intel["source"],
                    "marketTimestamp": intel["asOfUtc"],
                    "retrievalTimestamp": retrieval_ts,
                    "timeframe": "1d",
                    "dataStatus": "EOD (FRESH)",
                })
            b_txt = f"NSE Cash Breadth: {adv} advancing ({adv_pct}%) vs {dec} declining ({intel['breadth']['unchanged']} unchanged), A/D ratio {intel['breadth']['adRatio']}; {intel['breadth']['newHighs']} archive highs vs {intel['breadth']['newLows']} lows."
            facts.append(b_txt)

            vol_str = f"20D annualised NIFTY realised volatility is {rvol_20}% vs India VIX at {vix_val}." if rvol_20 is not None else f"India VIX closed at {vix_val}."
            reg_txt = f"Market Regime: {intel['regime']['classification']}. {vol_str} Top-10 equities represent {top10_pct}% of cash market turnover."
            interpretations.append(reg_txt)
            if top_secs:
                lead = ", ".join(f"{s['name']} ({s['rs']:+.2f}%)" for s in top_secs)
                lag = ", ".join(f"{s['name']} ({s['rs']:+.2f}%)" for s in bot_secs)
                interpretations.append(f"Sector Relative Strength vs NIFTY 50 — Leaders: {lead}. Laggards: {lag}.")
            if top_v:
                surge_txt = ", ".join(f"{x['symbol']} ({x['relativeVolume']}x vol, ₹{x['turnoverCr']} Cr)" for x in top_v)
                interpretations.append(f"Unusual volume expansion (>=₹5 Cr): {surge_txt}.")
            blocks.append({"claimType": "CALCULATION", "text": reg_txt, "source": intel["source"], "marketTimestamp": intel["asOfUtc"], "dataStatus": "EOD"})
            if rvol_20 is None:
                missing_data.append("20-day realised volatility requires >= 21 daily sessions in local archive.")
            sources_with_dates.append({"source": intel["source"], "as_of": intel["asOfIst"]})
            recommended_intent = {"view": "today", "instrumentId": primary_id}

        if ("TechnicalAnalyst" in agents or instruments) and primary_id:
            rec_meta = instrument_registry.get(primary_id)
            sym_label = (rec_meta.get("nseSymbol") or rec_meta.get("symbol")) if rec_meta else primary_id
            quote = await provider.get_quote(primary_id)
            pts = await provider.get_historical_data(primary_id, "1d")
            candles = [c.payload for c in pts]
            ind = compute_all_indicators(candles)
            ret_5d = round(((candles[-1].close / candles[-6].close) - 1.0) * 100.0, 2) if len(candles) >= 6 and candles[-6].close > 0 else None
            ret_20d = round(((candles[-1].close / candles[-21].close) - 1.0) * 100.0, 2) if len(candles) >= 21 and candles[-21].close > 0 else None
            hi_20 = round(max(c.high for c in candles[-20:]), 2) if len(candles) >= 2 else quote.payload.high
            lo_20 = round(min(c.low for c in candles[-20:]), 2) if len(candles) >= 2 else quote.payload.low
            dist_hi = round(((quote.payload.lastPrice / hi_20) - 1.0) * 100.0, 2) if hi_20 > 0 else 0.0
            vols = [float(c.volume) for c in candles if c.volume is not None]
            vol_ratio = round(float(vols[-1] / (sum(vols[-21:-1]) / len(vols[-21:-1]))), 2) if len(vols) >= 21 and sum(vols[-21:-1]) > 0 else None
            deliv_pct = _fetch_latest_delivery_pct(quote.instrumentId)
            def _num(series_key: str, dict_key: Optional[str] = None) -> Optional[float]:
                s = ind.get(series_key)
                if not s or not s.ready or s.latest is None:
                    return None
                val = s.latest.get(dict_key) if isinstance(s.latest, dict) and dict_key else s.latest
                if isinstance(val, (int, float)):
                    return round(float(val), 2)
                return None

            rsi_val = _num("rsi14")
            sma20_val = _num("sma20")
            ema20_val = _num("ema20")
            ema50_val = _num("ema50")
            atr_val = _num("atr14")
            atr_pct = round((atr_val / quote.payload.lastPrice) * 100.0, 2) if atr_val is not None and quote.payload.lastPrice > 0 else None
            atr_5d = round(atr_val * math.sqrt(5.0), 2) if atr_val is not None else None
            atr_5d_pct = round((atr_5d / quote.payload.lastPrice) * 100.0, 2) if atr_5d is not None and quote.payload.lastPrice > 0 else None
            atr1d_low = round(quote.payload.lastPrice - atr_val, 2) if atr_val is not None else None
            atr1d_high = round(quote.payload.lastPrice + atr_val, 2) if atr_val is not None else None
            atr5d_low = round(quote.payload.lastPrice - atr_5d, 2) if atr_5d is not None else None
            atr5d_high = round(quote.payload.lastPrice + atr_5d, 2) if atr_5d is not None else None
            adx_val = _num("adx14", "adx")
            plus_di = _num("adx14", "plusDI")
            minus_di = _num("adx14", "minusDI")
            macd_val = _num("macd", "macd")
            macd_sig = _num("macd", "signal")
            sim_stats = _compute_similarity_summary(candles, ind["rsi14"].values) if ind["rsi14"].ready else None

            tool_calls.append({
                "tool": "compute_all_indicators",
                "args": {"instrumentId": quote.instrumentId, "symbol": sym_label, "bars": len(candles)},
                "outputSummary": {
                    "symbol": sym_label,
                    "isin": quote.instrumentId,
                    "lastPrice": quote.payload.lastPrice,
                    "changePercent": quote.payload.changePercent,
                    "open": quote.payload.open,
                    "high": quote.payload.high,
                    "low": quote.payload.low,
                    "ret5dPct": ret_5d,
                    "ret20dPct": ret_20d,
                    "high20d": hi_20,
                    "low20d": lo_20,
                    "distFrom20dHighPct": dist_hi,
                    "volRatio20d": vol_ratio,
                    "deliveryPct": deliv_pct,
                    "rsi14": rsi_val,
                    "sma20": sma20_val,
                    "ema20": ema20_val,
                    "ema50": ema50_val,
                    "atr14": atr_val,
                    "atrPct": atr_pct,
                    "atr1dLow": atr1d_low,
                    "atr1dHigh": atr1d_high,
                    "atr5d": atr_5d,
                    "atr5dPct": atr_5d_pct,
                    "atr5dLow": atr5d_low,
                    "atr5dHigh": atr5d_high,
                    "adx14": adx_val,
                    "plusDI": plus_di,
                    "minusDI": minus_di,
                    "macd": macd_val,
                    "macdSignal": macd_sig,
                    "similarity": sim_stats,
                },
            })

            f_txt = (
                f"{sym_label} ({quote.instrumentId}) EOD close: ₹{quote.payload.lastPrice:,.2f} ({quote.payload.changePercent:+.2f}%) "
                f"[O ₹{quote.payload.open:,.2f} / H ₹{quote.payload.high:,.2f} / L ₹{quote.payload.low:,.2f}] over {len(candles)} sessions."
            )
            facts.append(f_txt)
            perf_parts = []
            if ret_5d is not None:
                perf_parts.append(f"5D return {ret_5d:+.2f}%")
            if ret_20d is not None:
                perf_parts.append(f"20D return {ret_20d:+.2f}%")
            if vol_ratio is not None:
                perf_parts.append(f"volume {vol_ratio}x 20D avg")
            if deliv_pct is not None:
                perf_parts.append(f"NSE delivery {deliv_pct}%")
            if perf_parts:
                facts.append(f"Multi-horizon activity for {sym_label}: {', '.join(perf_parts)}. 20D range ₹{lo_20:,.2f}–₹{hi_20:,.2f} ({dist_hi:+.2f}% from 20D high).")

            blocks.append({"claimType": "FACT", "text": f_txt, "instrument": quote.instrumentId, "source": quote.source, "marketTimestamp": quote.timestamp, "dataStatus": f"{quote.dataType} ({quote.freshness})"})
            if rsi_val is None:
                missing_data.append(ind["rsi14"].insufficientReason or "Insufficient bars for RSI(14); backfilling >= 15 sessions unlocks Wilder RSI.")
            else:
                ma_bits = []
                if sma20_val is not None:
                    ma_bits.append(f"SMA(20) ₹{sma20_val:,.2f}")
                if ema50_val is not None:
                    ma_bits.append(f"EMA(50) ₹{ema50_val:,.2f}")
                if ema20_val is not None and ema50_val is not None:
                    ma_state = (
                        "Above EMA20 & EMA50 (upward structure)"
                        if (quote.payload.lastPrice > ema20_val and quote.payload.lastPrice > ema50_val)
                        else ("Below EMA20 & EMA50 (weakness / pullback)" if (quote.payload.lastPrice < ema20_val and quote.payload.lastPrice < ema50_val) else "Mixed vs EMA20/EMA50")
                    )
                else:
                    ma_state = "Partial moving-average depth (<50 bars)"
                rsi_zone = "oversold (<30)" if rsi_val < 30 else ("overbought (>70)" if rsi_val > 70 else ("bullish momentum (50–70)" if rsi_val >= 50 else "subdued (30–50)"))
                adx_note = f"ADX(14) = {adx_val:.2f} (+DI {plus_di} / -DI {minus_di}, {'strong trend >=25' if adx_val >= 25 else 'rangebound <25'})" if adx_val is not None else ""
                macd_note = f"MACD {macd_val:.2f} vs Signal {macd_sig:.2f} ({'bullish bias' if macd_val >= macd_sig else 'bearish bias'})" if (macd_val is not None and macd_sig is not None) else ""
                atr_note = (
                    f"14D ATR ₹{atr_val:.2f} ({atr_pct}% daily range · 1D bounds ₹{atr1d_low:,.2f}–₹{atr1d_high:,.2f} · "
                    f"5D √5×ATR envelope ±₹{atr_5d:.2f} / ±{atr_5d_pct}%, bounds ₹{atr5d_low:,.2f}–₹{atr5d_high:,.2f})"
                    if (atr_val is not None and atr_pct is not None and atr_5d is not None and atr1d_low is not None and atr5d_low is not None)
                    else ""
                )
                ma_str = f"{'; ' + ', '.join(ma_bits)}" if ma_bits else ""
                interpretations.append(f"Structure: {ma_state}{ma_str} · Wilder RSI(14) = {rsi_val:.2f} [{rsi_zone}].")
                if any((adx_note, macd_note, atr_note)):
                    interpretations.append(" · ".join(x for x in (macd_note, adx_note, atr_note) if x) + ".")

            if sim_stats and sim_stats.get("ready"):
                interpretations.append(
                    f"Empirical 91-session similar setups ({sim_stats['similarDaysFound']} days on same SMA50 side & RSI band): "
                    f"{sim_stats['higher5DaysLaterPct']}% finished higher 5 sessions later, median {sim_stats['medianOutcomePct']:+.2f}% "
                    f"(8-in-10 range {sim_stats['p10OutcomePct']:+.2f}% to {sim_stats['p90OutcomePct']:+.2f}%)."
                )
            elif sim_stats is not None:
                if sim_stats.get("similarDaysFound", 0) >= 1:
                    interpretations.append(
                        f"Preliminary small-sample base rate ({sim_stats['similarDaysFound']} similar days < 8 min threshold): "
                        f"{sim_stats['higher5DaysLaterPct']}% closed higher 5D later, median {sim_stats['medianOutcomePct']:+.2f}% "
                        f"(observed range {sim_stats['p10OutcomePct']:+.2f}% to {sim_stats['p90OutcomePct']:+.2f}%; treat strictly as weak context)."
                    )
                missing_data.append(f"Only {sim_stats['similarDaysFound']} similar SMA50/RSI historical days in 91-bar window (need >=8 before publishing 5D distribution).")

            # Benchmark or peer comparison when requested
            if "compare" in q_low or len(instruments) >= 2:
                cmp_target = instruments[1] if len(instruments) >= 2 else ("IDX:NIFTY50" if quote.instrumentId != "IDX:NIFTY50" else None)
                if cmp_target:
                    try:
                        cq = await provider.get_quote(cmp_target)
                        cpts = await provider.get_historical_data(cmp_target, "1d")
                        c_candles = [c.payload for c in cpts]
                        c_5d = round(((c_candles[-1].close / c_candles[-6].close) - 1.0) * 100.0, 2) if len(c_candles) >= 6 and c_candles[-6].close > 0 else 0.0
                        c_20d = round(((c_candles[-1].close / c_candles[-21].close) - 1.0) * 100.0, 2) if len(c_candles) >= 21 and c_candles[-21].close > 0 else 0.0
                        c_meta = instrument_registry.get(cmp_target)
                        c_sym = (c_meta.get("nseSymbol") or c_meta.get("symbol")) if c_meta else cmp_target
                        rel_20d = round((ret_20d or 0.0) - c_20d, 2)
                        tool_calls.append({
                            "tool": "compare_relative_performance",
                            "args": {"primary": quote.instrumentId, "benchmark": cmp_target},
                            "outputSummary": {"benchSym": c_sym, "benchClose": cq.payload.lastPrice, "bench1dPct": cq.payload.changePercent, "bench5dPct": c_5d, "bench20dPct": c_20d, "relative20dPct": rel_20d},
                        })
                        interpretations.append(f"Relative Comparison vs {c_sym}: {c_sym} closed ₹{cq.payload.lastPrice:,.2f} (1D {cq.payload.changePercent:+.2f}%, 5D {c_5d:+.2f}%, 20D {c_20d:+.2f}%). {sym_label} relative 20D spread is {rel_20d:+.2f}%.")
                    except Exception:
                        pass

            sources_with_dates.append({"source": quote.source, "as_of": quote.timestamp})
            recommended_intent = {"view": "company", "instrumentId": quote.instrumentId}

        if "DerivativesAnalyst" in agents:
            try:
                chain = await provider.get_option_chain(primary_id)
                top_ce = max(chain["strikes"], key=lambda s: s.get("callOi", 0)) if chain.get("strikes") else None
                top_pe = max(chain["strikes"], key=lambda s: s.get("putOi", 0)) if chain.get("strikes") else None
                tool_calls.append({
                    "tool": "get_option_chain",
                    "args": {"underlying": primary_id},
                    "outputSummary": {
                        "spotPrice": chain["spotPrice"],
                        "pcrOi": chain["pcrOi"],
                        "maxPain": chain["maxPain"],
                        "expiry": chain["expiry"],
                        "maxCallOiStrike": top_ce["strike"] if top_ce else None,
                        "maxPutOiStrike": top_pe["strike"] if top_pe else None,
                    },
                })
                oi_wall = f" Highest Call OI strike: {top_ce['strike']}, Highest Put OI strike: {top_pe['strike']}." if (top_ce and top_pe) else ""
                f_txt = f"NSE FO Bhavcopy ({chain['expiry']}) anchored to spot ₹{chain['spotPrice']:,.2f}: PCR(OI) = {chain['pcrOi']}, Max Pain = ₹{chain['maxPain']:,.0f}.{oi_wall}"
                facts.append(f_txt)
                blocks.append({"claimType": "CALCULATION", "text": f_txt, "instrument": primary_id, "source": chain["source"], "dataStatus": chain["dataType"]})
                sources_with_dates.append({"source": chain["source"], "as_of": chain["timestampIst"]})
            except Exception as exc:
                missing_data.append(f"Option chain unavailable for {primary_id}: {exc}")
            recommended_intent = {"view": "derivatives", "instrumentId": primary_id}

        if "FundamentalAnalyst" in agents:
            fst = get_company_fundamentals_status(primary_id)
            tool_calls.append({"tool": "get_company_fundamentals_status", "args": {"instrumentId": primary_id}, "outputSummary": {"status": fst["status"]}})
            missing_data.append(fst["message"])
            blocks.append({"claimType": "FACT", "text": fst["message"], "instrument": primary_id, "source": "Fundamentals Registry", "dataStatus": "UNAVAILABLE"})

        if "RiskAnalyst" in agents:
            if user_portfolio is not None and len(user_portfolio.get("holdings", [])) > 0:
                pm = compute_portfolio_metrics(**user_portfolio)
                tool_calls.append({
                    "tool": "compute_portfolio_metrics",
                    "args": {"count": len(user_portfolio["holdings"])},
                    "outputSummary": {
                        "totalEquityInr": pm["totalEquityInr"],
                        "investedValue": pm["investedValue"],
                        "marketValue": pm["marketValue"],
                        "unrealisedPnl": pm["unrealisedPnl"],
                        "concentrationHhi": pm["concentrationHhi"],
                        "topStress": pm["stressScenarios"][0]["impactInr"] if pm.get("stressScenarios") else 0,
                    },
                })
                facts.append(f"Portfolio Holdings Audit: Invested ₹{pm['investedValue']:,.2f}, Market Value ₹{pm['marketValue']:,.2f}, Unrealised P&L ₹{pm['unrealisedPnl']:,.2f}. Total Equity ₹{pm['totalEquityInr']:,.2f}, HHI concentration: {pm['concentrationHhi']} ({pm['concentrationLabel']}).")
                if pm.get("stressScenarios"):
                    sc_txt = " · ".join(f"{s['name']}: ₹{s['impactInr']:,.0f}" for s in pm["stressScenarios"])
                    interpretations.append(f"Portfolio Stress Scenarios: {sc_txt}.")
                blocks.append({"claimType": "CALCULATION", "text": facts[-1], "source": "User Portfolio Store", "dataStatus": "EOD"})
                recommended_intent = {"view": "portfolio", "instrumentId": primary_id}
            else:
                missing_data.append("No portfolio holdings added yet. Add stocks or import a CSV in Portfolio or Risk Before Entry for position-level HHI & drawdown modeling.")

        if "QuantAnalyst" in agents:
            if "backtest" in q_low:
                pts = await provider.get_historical_data(primary_id, "1d")
                if len(pts) < 30:
                    missing_data.append(f"Stored EOD archive has {len(pts)} sessions for {primary_id}; causal backtest requires >= 30 sessions.")
                    blocks.append({"claimType": "FACT", "text": missing_data[-1], "dataStatus": "UNAVAILABLE"})
            else:
                hits = await run_radar_scan(provider_name=provider_name, limit=10)
                top_hits = [{"s": h["symbol"], "chg": h["changePercent"], "deliv": h.get("metricValues", {}).get("deliveryPct")} for h in hits[:3]]
                tool_calls.append({"tool": "run_radar_scan", "args": {"provider": provider.name}, "outputSummary": {"hitsCount": len(hits), "topHits": top_hits}})
                lead_syms = ", ".join(f"{x['s']} ({x['chg']:+.2f}%)" for x in top_hits)
                facts.append(f"Opportunity Radar surfaced {len(hits)} NSE instruments meeting EOD momentum & delivery criteria{f': {lead_syms}' if lead_syms else ''}.")
                blocks.append({"claimType": "CALCULATION", "text": facts[-1], "source": "NSE UDiFF CM & Delivery Bhavcopy", "dataStatus": "EOD"})
                recommended_intent = {"view": "radar", "instrumentId": primary_id}

        news_items: list[dict[str, Any]] = []
        wants_news = "ResearchAnalyst" in agents or "MarketAnalyst" in agents or any(k in q_low for k in ("news", "headline", "headlines", "info", "information", "update", "why", "predict", "outlook", "summarise", "summarize", "regime"))
        if wants_news and (not os.getenv("PYTEST_CURRENT_TEST") or os.getenv("ATLAS_ENABLE_NEWS_IN_TESTS", "").lower() == "true"):
            try:
                news_res = await fetch_financial_news(limit=25)
                all_items = news_res.get("items") or []
                meta_rec = instrument_registry.get(primary_id)
                match_terms = {t.lower() for t in (meta_rec.get("nseSymbol") if meta_rec else None, meta_rec.get("symbol") if meta_rec else None) if t}
                if meta_rec and meta_rec.get("name"):
                    first_word = str(meta_rec["name"]).split()[0].lower()
                    if len(first_word) >= 3:
                        match_terms.add(first_word)
                specific = [it for it in all_items if any(term in (it["title"] + " " + it.get("summary", "")).lower() for term in match_terms)]
                news_items = (specific[:4] if specific else all_items[:4])
                if news_items:
                    tool_calls.append({
                        "tool": "fetch_financial_news",
                        "args": {"terms": sorted(match_terms)[:3]},
                        "outputSummary": {
                            "status": news_res.get("status"),
                            "matchedTicker": bool(specific),
                            "headlines": [{"publisher": x["publisher"], "title": x["title"], "publishedAt": x["publishedAt"]} for x in news_items],
                        },
                    })
                    scope_lbl = "Ticker-matched RSS" if specific else "Broader Market & RBI RSS (no ticker-specific headline returned)"
                    facts.append(f"Curated Wire Headlines ({scope_lbl}): " + " | ".join(f"[{x['publisher']}] {sanitize_untrusted_text(x['title'])}" for x in news_items[:3]))
                    sources_with_dates.append({"source": news_res.get("source", "Publisher RSS"), "as_of": news_res.get("fetched_at")})
                else:
                    missing_data.append("Publisher RSS feeds returned no live headlines right now; market news wire unavailable.")
            except Exception as exc:
                missing_data.append(f"Publisher RSS feed unavailable: {exc}")

        if rag_hits and "ResearchAnalyst" in agents:
            snippet = sanitize_untrusted_text(rag_hits[0]["text"] if isinstance(rag_hits[0], dict) else rag_hits[0].text)
            interpretations.append(f"Reference framework ({rag_hits[0]['title'] if isinstance(rag_hits[0], dict) else rag_hits[0].title}): {snippet[:220]}")

        gem = await gemini_gateway.synthesize_analysis(
            query=query,
            data_pack={
                "facts": facts,
                "interpretations": interpretations,
                "newsHeadlines": news_items,
                "toolCalls": tool_calls,
                "missingData": missing_data,
            },
            contains_personal_trades=bool(user_portfolio and len(user_portfolio.get("holdings", [])) > 0),
            language=lang,
        )
        unmatched_check = {"passed": True, "unmatched": []}
        model_mode = "DETERMINISTIC_TOOLS_ONLY"
        cost_est = None
        gw: dict[str, Any] = {"provider": "gemini-live" if (gem and gem.get("used")) else "deterministic", "model": gem.get("model") if gem else None, "llmAvailable": bool(gem and gem.get("used"))}

        if gem and gem.get("used") and gem.get("text"):
            ok, bad = verify_numbers_grounded(gem["text"], tool_calls)
            unmatched_check = {"passed": ok, "unmatched": bad}
            cost_est = gem.get("costEstimate")
            if ok:
                model_mode = "GEMINI_LIVE"
                interpretations.insert(0, sanitize_untrusted_text(gem["text"]))
                blocks.insert(0, {"claimType": "INTERPRETATION", "text": interpretations[0], "source": f"Gemini ({gem['model']})"})
            else:
                conflicts.append(f"Gemini prose rejected by numeric verifier due to unmatched figures: {bad}")
        elif gem and gem.get("reason"):
            conflicts.append(gem["reason"])

        if model_mode == "DETERMINISTIC_TOOLS_ONLY":
            gw = await model_gateway.generate_synthesis(
                system_prompt="Summarize strictly using tool_calls numbers. Never invent prices or targets.",
                user_prompt=f"Query ({lang}): {query}\nFacts: {facts}\nInterpretations: {interpretations}\nTool outputs: {tool_calls}",
            )
            if gw.get("llmAvailable") and gw.get("text"):
                ok, bad = verify_numbers_grounded(gw["text"], tool_calls)
                unmatched_check = {"passed": ok, "unmatched": bad}
                if ok:
                    model_mode = "OLLAMA_LIVE"
                    interpretations.insert(0, sanitize_untrusted_text(gw["text"]))
                    blocks.insert(0, {"claimType": "INTERPRETATION", "text": interpretations[0], "source": f"ModelGateway ({gw['model']})"})
                else:
                    conflicts.append(f"LLM prose rejected by numeric verifier due to unmatched figures: {bad}")

        confidence = "HIGH (All numbers grounded in official NSE/BSE tool outputs)" if not missing_data else "PARTIAL (Some historical/filing series missing; stated explicitly)"
        blocks.append({"claimType": "ASSUMPTION", "text": labels["risk_note"], "source": "ATLAS Compliance Policy"})

        return {
            "query": query,
            "language": lang,
            "domain": domain,
            "modelMode": model_mode,
            "costEstimate": cost_est,
            "modelGateway": {k: v for k, v in gw.items() if k != "text"},
            "agentsInvoked": agents,
            "toolCalls": tool_calls,
            "structuredReport": {
                "facts": facts,
                "interpretation": interpretations,
                "conflictingEvidence": conflicts,
                "missingData": missing_data,
                "risks": risks,
                "sourcesWithDates": sources_with_dates,
                "confidence": confidence,
            },
            "blocks": blocks,
            "citations": citations,
            "unmatchedNumbersCheck": unmatched_check,
            "recommendedCanvasIntent": recommended_intent,
        }


atlas_orchestrator = ATLASOrchestrator()
