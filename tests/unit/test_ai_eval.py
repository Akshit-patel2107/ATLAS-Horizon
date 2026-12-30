import pytest
from atlas_services.ai.eval import run_ai_benchmark


@pytest.mark.asyncio
async def test_ai_benchmark_suite():
    report = await run_ai_benchmark()
    assert report["passed"] == report["total"]
    assert set(report["agentsCovered"]) == {
        "MarketAnalyst",
        "TechnicalAnalyst",
        "FundamentalAnalyst",
        "DerivativesAnalyst",
        "RiskAnalyst",
        "ResearchAnalyst",
        "QuantAnalyst",
    }
    assert set(report["languagesCovered"]) == {"en", "hi", "gu", "hinglish"}
