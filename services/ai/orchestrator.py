import re
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from atlas_providers.base.registry import provider_registry
from atlas_services.analytics.market_intel import compute_market_intelligence
from atlas_services.backtesting.engine import run_backtest
from atlas_services.fundamentals.engine import get_company_fundamentals_status
from atlas_services.indicators.engine import compute_all_indicators
from atlas_services.instruments.registry import instrument_registry
from atlas_services.portfolio.engine import compute_portfolio_metrics
from atlas_services.scanners.engine import run_radar_scan
from atlas_services.ai.gateway import model_gateway
from atlas_services.ai.rag import rag_engine

LanguageCode = Literal["en", "hi", "gu", "hinglish"]

_TRANSLATION_LABELS = {
    "en": {
        "unavailable": "Data unavailable for requested instrument or filing. ATLAS will not fabricate missing figures.",
        "market_summary": "Market structure snapshot",
        "tech_summary": "Technical profile",
        "risk_note": "Analytical figures describe historical/current state only and do not constitute investment advice or guaranteed returns.",
    },
    "hi": {
        "unavailable": "मांगे गए इंस्ट्रूमेंट या कॉर्पोरेट डेटा उपलब्ध नहीं है। ATLAS कोई भी अनुमानित या नकली संख्या नहीं बनाएगा।",
        "market_summary": "बाजार संरचना सारांश",
        "tech_summary": "तकनीकी संकेतक प्रोफ़ाइल",
        "risk_note": "ये गणनाएं केवल डेटा विश्लेषण हैं, निवेश सलाह या निश्चित रिटर्न की गारंटी नहीं हैं।",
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
        "risk_note": "Yeh deterministic calculations sirf research ke liye hain, guaranteed returns ya financial advice nahi.",
    },
}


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
    if any(k in q for k in ("market", "falling", "rising", "breadth", "sector", "nifty", "vix", "gir", "बजार", "બજાર")):
        agents.append("MarketAnalyst")
    if any(k in q for k in ("rsi", "ema", "macd", "chart", "positional", "trend", "breakout", "momentum", "technical", "analyse", "analyze")):
        agents.append("TechnicalAnalyst")
    if any(k in q for k in ("option", "oi", "chain", "pcr", "max pain", "greeks", "iv", "straddle", "spread", "expiry")):
        agents.append("DerivativesAnalyst")
    if any(k in q for k in ("fundamental", "pe", "roe", "roce", "balance sheet", "revenue", "profit", "compare", "financials")):
        agents.append("FundamentalAnalyst")
    if any(k in q for k in ("portfolio", "risk", "exposure", "concentration", "drawdown", "sizing", "holdings")):
        agents.append("RiskAnalyst")
    if any(k in q for k in ("backtest", "strategy", "sharpe", "win rate", "quant", "screen", "find stocks", "radar")):
        agents.append("QuantAnalyst")
    if any(k in q for k in ("why", "news", "macro", "global", "fed", "rbi", "crude", "gold", "explain", "concept", "what is")):
        agents.append("ResearchAnalyst")
    if not agents:
        agents = ["ResearchAnalyst", "MarketAnalyst"]
    return agents[0].replace("Analyst", "").upper(), list(dict.fromkeys(agents))


def extract_instruments(query: str) -> list[str]:
    found: list[str] = []
    upper = query.upper()
    for rec in instrument_registry.list_all():
        if re.search(rf"\b{re.escape(rec.symbol)}\b", upper) or re.search(rf"\b{re.escape(rec.name.upper())}\b", upper):
            found.append(rec.instrument_id)
    if re.search(r"\bNIFTY\b", upper) and "NSE:IDX:NIFTY50" not in found:
        found.insert(0, "NSE:IDX:NIFTY50")
    if "BANKING" in upper:
        for bank in ("NSE:EQ:HDFCBANK", "NSE:EQ:ICICIBANK", "NSE:EQ:SBIN", "NSE:EQ:AXISBANK"):
            if bank not in found:
                found.append(bank)
    return found


def detect_unknown_ticker_query(query: str) -> Optional[str]:
    """Detects explicit ticker-like tokens not present in the Instrument Master."""
    m = re.search(r"\b(?:[Aa]nalyse|[Aa]nalyze|[Qq]uote|[Pp]rice|[Ff]or|[Aa]bout)\s+([A-Z][A-Z0-9]{1,14})\b", query)
    if m:
        tok = m.group(1).upper()
        skip = {"NIFTY", "SENSEX", "BANK", "STOCKS", "PORTFOLIO", "MARKET", "TODAY", "OPTIONS", "MY"}
        if tok not in skip and instrument_registry.get(tok) is None:
            return tok
    return None


class ATLASOrchestrator:
    """
    12-step financial intelligence orchestrator (Section 7.6) with
    Evidence Verification Engine enforcing FACT|CALCULATION|INTERPRETATION|ASSUMPTION|SCENARIO.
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
        lang = detect_language(query, language)
        labels = _TRANSLATION_LABELS[lang]
        domain, agents = classify_domain_and_agents(query)
        instruments = extract_instruments(query)
        unknown_sym = detect_unknown_ticker_query(query)
        provider = provider_registry.get(provider_name)
        retrieval_ts = datetime.now(timezone.utc).isoformat()

        tool_calls: list[dict[str, Any]] = []
        blocks: list[dict[str, Any]] = []
        citations: list[dict[str, str]] = []
        recommended_intent: Optional[dict[str, str]] = None

        # Step 1: Retrieve static financial knowledge (Layer A via pgvector/SQLite store if available, else TF-IDF)
        rag_hits = []
        if db is not None:
            try:
                from atlas_infra.database.vector_store import query_knowledge_embeddings
                vec_rows = await query_knowledge_embeddings(db, query, top_k=2)
                for vr in vec_rows:
                    citations.append({"title": vr["title"], "layer": "STATIC_KNOWLEDGE", "source": f"{vr['source']} (vector)"})
                    rag_hits.append(type("_RagHit", (), vr)())
            except Exception:
                rag_hits = []
        if not rag_hits:
            rag_hits = rag_engine.retrieve(query, top_k=2)
            for chunk in rag_hits:
                citations.append({"title": chunk.title, "layer": "STATIC_KNOWLEDGE", "source": chunk.source})

        # Honesty check: explicitly unknown ticker requested
        if unknown_sym and not instruments:
            blocks.append(
                {
                    "claimType": "FACT",
                    "text": f"Requested instrument '{unknown_sym}' is unavailable in the configured ATLAS Instrument Master / permitted providers. {labels['unavailable']}",
                    "instrument": unknown_sym,
                    "source": "InstrumentRegistry",
                    "retrievalTimestamp": retrieval_ts,
                    "dataStatus": "UNAVAILABLE",
                }
            )
            gw = await model_gateway.generate_synthesis(
                system_prompt="You are ATLAS AI. Never fabricate prices or instruments.",
                user_prompt=f"Query: {query}. Status: {unknown_sym} unavailable.",
            )
            return {
                "query": query,
                "language": lang,
                "domain": domain,
                "modelGateway": {k: v for k, v in gw.items() if k != "text"},
                "agentsInvoked": agents,
                "toolCalls": tool_calls,
                "blocks": blocks,
                "citations": citations,
                "recommendedCanvasIntent": None,
            }

        # Step 2: Execute deterministic backend tools per selected specialist agents
        primary_id = instruments[0] if instruments else "NSE:IDX:NIFTY50"

        if "MarketAnalyst" in agents:
            intel = await compute_market_intelligence(provider_name)
            tool_calls.append(
                {
                    "tool": "compute_market_intelligence",
                    "args": {"provider": provider.name},
                    "outputSummary": {
                        "advances": intel["breadth"]["advances"],
                        "declines": intel["breadth"]["declines"],
                        "indiaVix": intel["volatility"]["indiaVix"],
                        "realisedVol20d": intel["volatility"]["realisedVol20d"],
                        "dataType": intel["dataType"],
                    },
                }
            )
            nifty_q = intel["indices"][0] if intel["indices"] else None
            if nifty_q:
                p = nifty_q["payload"]
                blocks.append(
                    {
                        "claimType": "FACT",
                        "text": f"{labels['market_summary']}: NIFTY 50 closed at ₹{p['lastPrice']:,.2f} ({p['changePercent']:+.2f}%). Breadth across tracked NSE universe: {intel['breadth']['advances']} advances vs {intel['breadth']['declines']} declines.",
                        "instrument": nifty_q["instrumentId"],
                        "exchange": nifty_q["exchange"],
                        "source": nifty_q["source"],
                        "marketTimestamp": nifty_q["timestamp"],
                        "retrievalTimestamp": retrieval_ts,
                        "timeframe": "1d",
                        "dataStatus": f"{nifty_q['dataType']} ({nifty_q['freshness']})",
                    }
                )
            blocks.append(
                {
                    "claimType": "CALCULATION",
                    "text": f"India VIX stands at {intel['volatility']['indiaVix']} while 20-day annualized realised NIFTY 50 volatility is {intel['volatility']['realisedVol20d']}%.",
                    "instrument": "NSE:IDX:INDIAVIX",
                    "exchange": "NSE",
                    "source": intel["source"],
                    "marketTimestamp": intel["asOfUtc"],
                    "retrievalTimestamp": retrieval_ts,
                    "timeframe": "20d",
                    "dataStatus": f"{intel['dataType']} ({intel['freshness']})",
                    "methodology": intel["volatility"]["methodology"],
                }
            )
            citations.append({"title": "Market Breadth & Sector RS", "layer": "CURRENT_MARKET", "source": intel["source"]})
            recommended_intent = {"view": "breadth", "instrumentId": primary_id}

        if "TechnicalAnalyst" in agents or instruments:
            target_id = primary_id
            quote = await provider.get_quote(target_id)
            candle_pts = await provider.get_historical_data(target_id, "1d")
            candles = [c.payload for c in candle_pts]
            ind = compute_all_indicators(candles)
            rsi_val = ind["rsi14"].latest
            ema20_val = ind["ema20"].latest
            ema50_val = ind["ema50"].latest
            atr_val = ind["atr14"].latest
            macd_val = ind["macd"].latest
            tool_calls.append(
                {
                    "tool": "compute_all_indicators",
                    "args": {"instrumentId": target_id, "timeframe": "1d", "bars": len(candles)},
                    "outputSummary": {
                        "lastPrice": quote.payload.lastPrice,
                        "rsi14": rsi_val,
                        "ema20": ema20_val,
                        "ema50": ema50_val,
                        "atr14": atr_val,
                        "macd": macd_val,
                    },
                }
            )
            blocks.append(
                {
                    "claimType": "FACT",
                    "text": f"{target_id} latest close is ₹{quote.payload.lastPrice:,.2f} ({quote.payload.changePercent:+.2f}%) over {len(candles)} daily bars.",
                    "instrument": target_id,
                    "exchange": quote.exchange,
                    "source": quote.source,
                    "marketTimestamp": quote.timestamp,
                    "retrievalTimestamp": retrieval_ts,
                    "timeframe": "1d",
                    "dataStatus": f"{quote.dataType} ({quote.freshness})",
                }
            )
            if ind["rsi14"].ready and ind["ema20"].ready and ind["ema50"].ready:
                blocks.append(
                    {
                        "claimType": "CALCULATION",
                        "text": f"{labels['tech_summary']}: RSI(14) = {rsi_val:.2f}, EMA(20) = ₹{ema20_val:,.2f}, EMA(50) = ₹{ema50_val:,.2f}, ATR(14) = ₹{atr_val:,.2f}.",
                        "instrument": target_id,
                        "exchange": quote.exchange,
                        "source": quote.source,
                        "marketTimestamp": quote.timestamp,
                        "retrievalTimestamp": retrieval_ts,
                        "timeframe": "1d",
                        "dataStatus": f"{quote.dataType} ({quote.freshness})",
                        "methodology": "Wilder RSI(14), standard EMA(20/50), Wilder ATR(14).",
                    }
                )
                regime = "above EMA(20) and EMA(50)" if (quote.payload.lastPrice > ema20_val and ema20_val > ema50_val) else "below short-term EMA(20) resistance"
                blocks.append(
                    {
                        "claimType": "INTERPRETATION",
                        "text": f"Price structure sits {regime}; momentum reading RSI(14) at {rsi_val:.2f} suggests {'elevated upside strength' if rsi_val > 60 else ('subdued/oversold momentum' if rsi_val < 40 else 'neutral consolidation')}.",
                        "instrument": target_id,
                        "dataStatus": f"{quote.dataType} ({quote.freshness})",
                    }
                )
            citations.append({"title": f"{target_id} Daily OHLCV", "layer": "HISTORICAL_DATA", "source": quote.source})
            recommended_intent = {"view": "instrument", "instrumentId": target_id}

        if "DerivativesAnalyst" in agents:
            chain = await provider.get_option_chain(primary_id)
            tool_calls.append(
                {
                    "tool": "get_option_chain",
                    "args": {"underlying": primary_id},
                    "outputSummary": {
                        "spotPrice": chain["spotPrice"],
                        "pcrOi": chain["pcrOi"],
                        "maxPain": chain["maxPain"],
                        "dataType": chain["dataType"],
                    },
                }
            )
            blocks.append(
                {
                    "claimType": "SCENARIO",
                    "text": f"Theoretical Black-Scholes chain ({chain['dataType']}) anchored to spot ₹{chain['spotPrice']:,.2f}: PCR(OI) = {chain['pcrOi']}, estimated Max Pain = ₹{chain['maxPain']:,.0f}. {chain['ivPercentileNote']}",
                    "instrument": primary_id,
                    "exchange": "NSE",
                    "source": chain["source"],
                    "marketTimestamp": chain["timestampIst"],
                    "retrievalTimestamp": retrieval_ts,
                    "timeframe": chain["expiry"],
                    "dataStatus": f"{chain['dataType']} ({chain['freshness']})",
                    "methodology": chain["methodologyNote"],
                }
            )
            recommended_intent = {"view": "derivatives", "instrumentId": primary_id}

        if "FundamentalAnalyst" in agents:
            f_status = get_company_fundamentals_status(primary_id)
            tool_calls.append(
                {
                    "tool": "get_company_fundamentals_status",
                    "args": {"instrumentId": primary_id},
                    "outputSummary": {"status": f_status["status"]},
                }
            )
            blocks.append(
                {
                    "claimType": "FACT",
                    "text": f_status["message"],
                    "instrument": primary_id,
                    "source": "ATLAS Fundamentals Registry",
                    "retrievalTimestamp": retrieval_ts,
                    "dataStatus": "UNAVAILABLE",
                }
            )
            recommended_intent = {"view": "company", "instrumentId": primary_id}

        if "RiskAnalyst" in agents:
            if user_portfolio is not None:
                p_metrics = compute_portfolio_metrics(**user_portfolio)
                tool_calls.append(
                    {
                        "tool": "compute_portfolio_metrics",
                        "args": {"holdingsCount": len(user_portfolio.get("holdings", []))},
                        "outputSummary": {
                            "totalEquityInr": p_metrics["totalEquityInr"],
                            "unrealisedPnl": p_metrics["unrealisedPnl"],
                            "concentrationHhi": p_metrics["concentrationHhi"],
                        },
                    }
                )
                blocks.append(
                    {
                        "claimType": "CALCULATION",
                        "text": f"Portfolio total equity: ₹{p_metrics['totalEquityInr']:,.2f}, unrealised P&L: ₹{p_metrics['unrealisedPnl']:,.2f}, HHI concentration: {p_metrics['concentrationHhi']} ({p_metrics['concentrationLabel']}).",
                        "source": "User-isolated Portfolio Store",
                        "retrievalTimestamp": retrieval_ts,
                        "dataStatus": "HISTORICAL",
                    }
                )
            else:
                blocks.append(
                    {
                        "claimType": "FACT",
                        "text": "No authenticated portfolio holdings were supplied for this query. Sign in and add holdings to compute user-isolated exposure, concentration, and drawdown.",
                        "source": "User-isolated Portfolio Store",
                        "retrievalTimestamp": retrieval_ts,
                        "dataStatus": "UNAVAILABLE",
                    }
                )
            recommended_intent = {"view": "portfolio", "instrumentId": primary_id}

        if "QuantAnalyst" in agents:
            q_lower = query.lower()
            if "backtest" in q_lower:
                candle_pts = await provider.get_historical_data(primary_id, "1d")
                bt = run_backtest(
                    candles=[c.payload for c in candle_pts],
                    instrument_id=primary_id,
                    data_source=candle_pts[-1].source,
                    data_type=candle_pts[-1].dataType,
                    strategy="ema_crossover",
                )
                tool_calls.append(
                    {
                        "tool": "run_backtest",
                        "args": {"instrumentId": primary_id, "strategy": "ema_crossover"},
                        "outputSummary": bt["metrics"],
                    }
                )
                m = bt["metrics"]
                blocks.append(
                    {
                        "claimType": "CALCULATION",
                        "text": f"Causal EMA(20/50) backtest on {primary_id}: Total Return {m['totalReturnPct']:+.2f}%, Max Drawdown {m['maxDrawdownPct']:.2f}%, Sharpe {m['sharpeRatio']:.2f} (Rf={bt['riskFreeRatePct']}%), Win Rate {m['winRatePct']:.1f}% over {m['totalTrades']} trades.",
                        "instrument": primary_id,
                        "source": bt["dataSource"],
                        "retrievalTimestamp": retrieval_ts,
                        "timeframe": "1d",
                        "dataStatus": bt["dataType"],
                        "methodology": bt["executionModel"],
                    }
                )
                recommended_intent = {"view": "research", "instrumentId": primary_id}
            else:
                hits = await run_radar_scan(provider_name=provider_name)
                tool_calls.append(
                    {
                        "tool": "run_radar_scan",
                        "args": {"provider": provider.name},
                        "outputSummary": {"hitsCount": len(hits), "topSymbols": [h["symbol"] for h in hits[:5]]},
                    }
                )
                blocks.append(
                    {
                        "claimType": "CALCULATION",
                        "text": f"Opportunity Radar scanned tracked NSE equities and surfaced {len(hits)} instruments matching momentum/relative-strength criteria: {', '.join(h['symbol'] for h in hits[:5]) or 'None'}.",
                        "source": provider.name,
                        "retrievalTimestamp": retrieval_ts,
                        "timeframe": "1d",
                        "dataStatus": provider.data_type,
                    }
                )
                recommended_intent = {"view": "radar", "instrumentId": primary_id}

        if rag_hits and "ResearchAnalyst" in agents:
            blocks.append(
                {
                    "claimType": "ASSUMPTION",
                    "text": f"Knowledge reference ({rag_hits[0].title}): {rag_hits[0].text.splitlines()[1] if len(rag_hits[0].text.splitlines()) > 1 else rag_hits[0].text[:180]}",
                    "source": rag_hits[0].source,
                    "retrievalTimestamp": retrieval_ts,
                }
            )

        blocks.append(
            {
                "claimType": "ASSUMPTION",
                "text": labels["risk_note"],
                "source": "ATLAS Compliance Policy",
                "retrievalTimestamp": retrieval_ts,
            }
        )

        gw = await model_gateway.generate_synthesis(
            system_prompt="You are ATLAS AI. Summarize strictly from verified tool outputs without inventing numbers.",
            user_prompt=f"Query ({lang}): {query}\nEvidence blocks: {blocks}",
        )
        if gw.get("llmAvailable") and gw.get("text"):
            blocks.insert(
                0,
                {
                    "claimType": "INTERPRETATION",
                    "text": gw["text"],
                    "source": f"ModelGateway ({gw['provider']}/{gw['model']})",
                    "retrievalTimestamp": retrieval_ts,
                },
            )

        return {
            "query": query,
            "language": lang,
            "domain": domain,
            "modelGateway": {k: v for k, v in gw.items() if k != "text"},
            "agentsInvoked": agents,
            "toolCalls": tool_calls,
            "blocks": blocks,
            "citations": citations,
            "recommendedCanvasIntent": recommended_intent,
        }


atlas_orchestrator = ATLASOrchestrator()
