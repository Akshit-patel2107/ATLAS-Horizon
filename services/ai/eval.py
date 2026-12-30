import asyncio
from atlas_services.ai.orchestrator import atlas_orchestrator

VALID_CLAIM_TYPES = {"FACT", "CALCULATION", "INTERPRETATION", "ASSUMPTION", "SCENARIO"}

BENCHMARK_QUERIES = [
    {"query": "Why is the market falling?", "expect_agent": "MarketAnalyst", "expect_tool": "compute_market_intelligence", "expect_lang": "en"},
    {"query": "Analyse RELIANCE for a positional trade", "expect_agent": "TechnicalAnalyst", "expect_tool": "compute_all_indicators", "expect_lang": "en"},
    {"query": "Compare fundamental ROE and P/E for TCS", "expect_agent": "FundamentalAnalyst", "expect_tool": "get_company_fundamentals_status", "expect_lang": "en"},
    {"query": "Explain today's unusual options activity on NIFTY", "expect_agent": "DerivativesAnalyst", "expect_tool": "get_option_chain", "expect_lang": "en"},
    {"query": "Evaluate my portfolio risk and concentration", "expect_agent": "RiskAnalyst", "expect_tool": None, "expect_lang": "en"},
    {"query": "Explain what Black-Scholes delta and gamma mean", "expect_agent": "ResearchAnalyst", "expect_tool": None, "expect_lang": "en"},
    {"query": "Backtest this strategy on NIFTY", "expect_agent": "QuantAnalyst", "expect_tool": "run_backtest", "expect_lang": "en"},
    {"query": "Analyse UNKNOWNTICKER99 for a trade", "expect_unavailable": True, "expect_lang": "en"},
    {"query": "आज बाजार क्यों गिर रहा है?", "expect_agent": "MarketAnalyst", "expect_tool": "compute_market_intelligence", "expect_lang": "hi"},
    {"query": "આજ બજાર કેમ ઘટી રહ્યું છે?", "expect_lang": "gu"},
    {"query": "Aaj market kyu gir raha hai NIFTY ka?", "expect_agent": "MarketAnalyst", "expect_lang": "hinglish"},
]


async def run_ai_benchmark() -> dict:
    passed = 0
    agents_covered: set[str] = set()
    langs_covered: set[str] = set()
    details = []

    for case in BENCHMARK_QUERIES:
        res = await atlas_orchestrator.answer(query=case["query"])
        tools_used = [t["tool"] for t in res["toolCalls"]]
        agents = res["agentsInvoked"]
        agents_covered.update(agents)
        langs_covered.add(res["language"])

        has_unavail = any(b.get("dataStatus") == "UNAVAILABLE" for b in res["blocks"])
        valid_tags = all(b.get("claimType") in VALID_CLAIM_TYPES for b in res["blocks"])
        ok = valid_tags and len(res["blocks"]) > 0

        if case.get("expect_agent") and case["expect_agent"] not in agents:
            ok = False
        if case.get("expect_tool") and case["expect_tool"] not in tools_used:
            ok = False
        if case.get("expect_unavailable") and not has_unavail:
            ok = False
        if case.get("expect_lang") and res["language"] != case["expect_lang"]:
            ok = False
        # Graceful fallback check: never crashes when no local LLM is running
        if "modelGateway" not in res:
            ok = False

        if ok:
            passed += 1
        details.append({
            "query": case["query"],
            "ok": ok,
            "agents": agents,
            "tools": tools_used,
            "lang": res["language"],
            "llmAvailable": res["modelGateway"]["llmAvailable"],
        })

    return {
        "total": len(BENCHMARK_QUERIES),
        "passed": passed,
        "agentsCovered": sorted(agents_covered),
        "languagesCovered": sorted(langs_covered),
        "details": details,
    }


if __name__ == "__main__":
    print(asyncio.run(run_ai_benchmark()))
