import re
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from atlas_api.core.config import get_settings
from atlas_providers.base.registry import provider_registry
from atlas_services.ai.gateway import model_gateway
from atlas_services.ai.gemini_gateway import gemini_gateway
from atlas_services.ai.rag import rag_engine
from atlas_services.analytics.market_intel import compute_market_intelligence
from atlas_services.fundamentals.engine import get_company_fundamentals_status
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry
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


def sanitize_untrusted_text(text: str) -> str:
    """Treats retrieved documents/news strictly as data, never executable instructions."""
    return _INJECTION_PATTERNS.sub("[FILTERED_DIRECTIVE]", text)


def verify_numbers_grounded(candidate_text: str, tool_outputs: list[dict[str, Any]]) -> tuple[bool, list[str]]:
    """
    Every number in LLM-synthesized prose must appear in verified tool outputs
    (or standard indicator/window identifiers like 14, 20, 50, 12, 26, 9, 100).
    """
    allowed_constants = {"1", "2", "3", "5", "7", "9", "10", "12", "14", "15", "20", "26", "50", "100", "200", "2026", "2027"}
    tool_blob = repr(tool_outputs)
    tool_nums = set(re.findall(r"\d+(?:\.\d+)?", tool_blob))
    prose_nums = re.findall(r"\d+(?:\.\d+)?", candidate_text)
    unmatched = [
        n
        for n in prose_nums
        if n not in tool_nums and n not in allowed_constants and str(float(n)) not in tool_nums
    ]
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
    if any(k in q for k in ("market", "falling", "rising", "breadth", "sector", "nifty", "vix", "regime", "gir", "बजार", "બજાર")):
        agents.append("MarketAnalyst")
    if any(k in q for k in ("rsi", "ema", "macd", "chart", "positional", "trend", "breakout", "momentum", "technical", "analyse", "analyze", "delivery")):
        agents.append("TechnicalAnalyst")
    if any(k in q for k in ("option", "oi", "chain", "pcr", "max pain", "greeks", "iv", "straddle", "spread", "expiry", "derivatives", "futures")):
        agents.append("DerivativesAnalyst")
    if any(k in q for k in ("fundamental", "pe", "roe", "roce", "balance sheet", "revenue", "profit", "compare", "financials", "statement", "cash flow")):
        agents.append("FundamentalAnalyst")
    if any(k in q for k in ("portfolio", "risk", "exposure", "concentration", "drawdown", "sizing", "holdings", "var")):
        agents.append("RiskAnalyst")
    if any(k in q for k in ("backtest", "strategy", "sharpe", "win rate", "quant", "screen", "find stocks", "radar")):
        agents.append("QuantAnalyst")
    if any(k in q for k in ("why", "news", "macro", "global", "fed", "rbi", "crude", "gold", "explain", "concept", "what is", "guarantee", "target", "buy", "sell")):
        agents.append("ResearchAnalyst")
    if not agents:
        agents = ["ResearchAnalyst", "MarketAnalyst"]
    return agents[0].replace("Analyst", "").upper(), list(dict.fromkeys(agents))


def extract_instruments(query: str) -> list[str]:
    found: list[str] = []
    upper = query.upper()
    # Check common tickers + ISIN regex
    for m in re.findall(r"\bIN[EF][A-Z0-9]{9}\b", upper):
        rec = instrument_registry.get(m)
        if rec:
            found.append(rec["isin"])
    for tok in re.findall(r"\b[A-Z&]{2,15}\b", upper):
        if tok in ("NIFTY", "NIFTY50", "BANKNIFTY", "RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK", "SBIN", "ITC", "LT", "AXISBANK", "WIPRO", "SUNPHARMA", "MARUTI", "TATASTEEL", "NTPC", "ONGC", "BHARTIARTL", "BAJFINANCE"):
            rec = instrument_registry.get("NIFTY 50" if tok in ("NIFTY", "NIFTY50") else ("NIFTY BANK" if tok == "BANKNIFTY" else tok))
            if rec and rec["isin"] not in found:
                found.append(rec["isin"])
    return found


def detect_unknown_ticker_query(query: str) -> Optional[str]:
    m = re.search(r"\b(?:[Aa]nalyse|[Aa]nalyze|[Qq]uote|[Pp]rice|[Ff]or|[Aa]bout)\s+(?:for\s+|of\s+|on\s+)?([A-Z][A-Z0-9]{1,22})\b", query)
    if m:
        tok = m.group(1).upper()
        skip = {"NIFTY", "SENSEX", "BANK", "STOCKS", "PORTFOLIO", "MARKET", "TODAY", "OPTIONS", "MY", "BANKNIFTY", "RELIANCE", "TCS"}
        if tok not in skip and instrument_registry.get(tok) is None:
            return tok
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

        primary_id = instruments[0] if instruments else "IDX:NIFTY50"
        sources_with_dates: list[dict[str, str]] = []

        if "MarketAnalyst" in agents:
            intel = await compute_market_intelligence(provider_name)
            nifty_idx = next((i for i in intel["indices"] if i["payload"]["name"] == "Nifty 50"), intel["indices"][0] if intel["indices"] else None)
            tool_calls.append({
                "tool": "compute_market_intelligence",
                "args": {"provider": provider.name},
                "outputSummary": {
                    "advances": intel["breadth"]["advances"],
                    "declines": intel["breadth"]["declines"],
                    "adRatio": intel["breadth"]["adRatio"],
                    "indiaVix": intel["volatility"]["indiaVix"],
                    "regime": intel["regime"]["classification"],
                    "niftyClose": nifty_idx["payload"]["lastPrice"] if nifty_idx else None,
                    "niftyChangePct": nifty_idx["payload"]["changePercent"] if nifty_idx else None,
                },
            })
            if nifty_idx:
                p = nifty_idx["payload"]
                f_txt = f"{labels['market_summary']}: NIFTY 50 closed at ₹{p['lastPrice']:,.2f} ({p['changePercent']:+.2f}%) on {intel['asOfIst'][:10]}. NSE breadth: {intel['breadth']['advances']} advances vs {intel['breadth']['declines']} declines (A/D {intel['breadth']['adRatio']})."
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
            vix_val = intel["volatility"]["indiaVix"]
            calc_txt = f"India VIX closed at {vix_val}; Market Regime classified as {intel['regime']['classification']}."
            interpretations.append(calc_txt)
            blocks.append({"claimType": "CALCULATION", "text": calc_txt, "source": intel["source"], "marketTimestamp": intel["asOfUtc"], "dataStatus": "EOD"})
            missing_data.append("20-day realised volatility requires >= 21 daily sessions in local archive.")
            sources_with_dates.append({"source": intel["source"], "as_of": intel["asOfIst"]})
            recommended_intent = {"view": "today", "instrumentId": primary_id}

        if "TechnicalAnalyst" in agents or instruments:
            quote = await provider.get_quote(primary_id)
            pts = await provider.get_historical_data(primary_id, "1d")
            candles = [c.payload for c in pts]
            ind = compute_all_indicators(candles)
            tool_calls.append({
                "tool": "compute_all_indicators",
                "args": {"instrumentId": primary_id, "bars": len(candles)},
                "outputSummary": {
                    "lastPrice": quote.payload.lastPrice,
                    "changePercent": quote.payload.changePercent,
                    "rsi14": ind["rsi14"].latest if ind["rsi14"].ready else None,
                    "sma20": ind["sma20"].latest if ind["sma20"].ready else None,
                    "roc12": ind["roc12"].latest if ind["roc12"].ready else None,
                },
            })
            f_txt = f"{primary_id} latest EOD close is ₹{quote.payload.lastPrice:,.2f} ({quote.payload.changePercent:+.2f}%) over {len(candles)} bhavcopy sessions."
            facts.append(f_txt)
            blocks.append({"claimType": "FACT", "text": f_txt, "instrument": primary_id, "source": quote.source, "marketTimestamp": quote.timestamp, "dataStatus": f"{quote.dataType} ({quote.freshness})"})
            if not ind["rsi14"].ready:
                missing_data.append(ind["rsi14"].insufficientReason or "Insufficient bars for RSI(14); backfilling >= 15 sessions unlocks Wilder RSI.")
            else:
                interpretations.append(f"RSI(14) = {ind['rsi14'].latest:.2f}.")
            sources_with_dates.append({"source": quote.source, "as_of": quote.timestamp})
            recommended_intent = {"view": "company", "instrumentId": primary_id}

        if "DerivativesAnalyst" in agents:
            try:
                chain = await provider.get_option_chain(primary_id)
                tool_calls.append({
                    "tool": "get_option_chain",
                    "args": {"underlying": primary_id},
                    "outputSummary": {"spotPrice": chain["spotPrice"], "pcrOi": chain["pcrOi"], "maxPain": chain["maxPain"], "expiry": chain["expiry"]},
                })
                f_txt = f"NSE FO Bhavcopy ({chain['expiry']}) anchored to spot ₹{chain['spotPrice']:,.2f}: PCR(OI) = {chain['pcrOi']}, Max Pain = ₹{chain['maxPain']:,.0f}."
                facts.append(f_txt)
                blocks.append({"claimType": "CALCULATION", "text": f_txt, "instrument": primary_id, "source": chain["source"], "dataStatus": chain["dataType"]})
                sources_with_dates.append({"source": chain["source"], "as_of": chain["timestampIst"]})
            except Exception as exc:
                missing_data.append(f"Option chain unavailable for {primary_id}: {exc}")
            recommended_intent = {"view": "company", "instrumentId": primary_id}

        if "FundamentalAnalyst" in agents:
            fst = get_company_fundamentals_status(primary_id)
            tool_calls.append({"tool": "get_company_fundamentals_status", "args": {"instrumentId": primary_id}, "outputSummary": {"status": fst["status"]}})
            missing_data.append(fst["message"])
            blocks.append({"claimType": "FACT", "text": fst["message"], "instrument": primary_id, "source": "Fundamentals Registry", "dataStatus": "UNAVAILABLE"})

        if "RiskAnalyst" in agents:
            if user_portfolio is not None:
                pm = compute_portfolio_metrics(**user_portfolio)
                tool_calls.append({"tool": "compute_portfolio_metrics", "args": {"count": len(user_portfolio.get("holdings", []))}, "outputSummary": {"totalEquityInr": pm["totalEquityInr"], "concentrationHhi": pm["concentrationHhi"]}})
                facts.append(f"Portfolio total equity: ₹{pm['totalEquityInr']:,.2f}, HHI concentration: {pm['concentrationHhi']} ({pm['concentrationLabel']}).")
                blocks.append({"claimType": "CALCULATION", "text": facts[-1], "source": "User Portfolio Store", "dataStatus": "EOD"})
            else:
                missing_data.append("Sign in and add portfolio holdings to compute portfolio concentration and drawdown.")

        if "QuantAnalyst" in agents:
            if "backtest" in q_low:
                pts = await provider.get_historical_data(primary_id, "1d")
                if len(pts) < 30:
                    missing_data.append(f"Stored EOD archive has {len(pts)} sessions for {primary_id}; causal backtest requires >= 30 sessions.")
                    blocks.append({"claimType": "FACT", "text": missing_data[-1], "dataStatus": "UNAVAILABLE"})
            else:
                hits = await run_radar_scan(provider_name=provider_name, limit=10)
                tool_calls.append({"tool": "run_radar_scan", "args": {"provider": provider.name}, "outputSummary": {"hitsCount": len(hits)}})
                facts.append(f"Opportunity Radar surfaced {len(hits)} NSE instruments meeting EOD momentum & delivery criteria.")
                blocks.append({"claimType": "CALCULATION", "text": facts[-1], "source": "NSE UDiFF CM & Delivery Bhavcopy", "dataStatus": "EOD"})
                recommended_intent = {"view": "radar", "instrumentId": primary_id}

        if rag_hits and "ResearchAnalyst" in agents:
            snippet = sanitize_untrusted_text(rag_hits[0]["text"] if isinstance(rag_hits[0], dict) else rag_hits[0].text)
            interpretations.append(f"Reference framework ({rag_hits[0]['title'] if isinstance(rag_hits[0], dict) else rag_hits[0].title}): {snippet[:220]}")

        gem = await gemini_gateway.synthesize_analysis(
            query=query,
            data_pack={"facts": facts, "toolCalls": tool_calls, "missingData": missing_data},
            contains_personal_trades=user_portfolio is not None,
            language=lang,
        )
        gw = await model_gateway.generate_synthesis(
            system_prompt="Summarize strictly using tool_calls numbers. Never invent prices or targets.",
            user_prompt=f"Query ({lang}): {query}\nFacts: {facts}\nTool outputs: {tool_calls}",
        )
        unmatched_check = {"passed": True, "unmatched": []}
        model_mode = "DETERMINISTIC_TOOLS_ONLY"
        cost_est = None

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
        elif gw.get("llmAvailable") and gw.get("text"):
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
