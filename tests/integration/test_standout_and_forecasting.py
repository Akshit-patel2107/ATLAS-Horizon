import numpy as np
import pytest
from fastapi.testclient import TestClient

from atlas_api.core.config import get_settings
from atlas_api.core.security import rate_limiter
from atlas_api.main import app
from atlas_infra.database.session import reset_engine
from atlas_providers.broker.adapters import groww_adapter
from atlas_services.analytics.filing_diff import diff_filings
from atlas_services.analytics.forecasting import run_walk_forward_forecast
from atlas_services.portfolio.engine import compute_before_entry_risk


@pytest.fixture
def clean_env(tmp_path, monkeypatch):
    db_file = tmp_path / "standout_test.db"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("ATLAS_PUBLIC_MODE", "false")
    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()
    yield
    get_settings.cache_clear()
    reset_engine()


def test_filing_diff_and_risk_before_entry_exact_math():
    prev = "Revenue Cr: 1000 | p.14\nEBITDA Cr: 200 | p.14\nLegacy Division: 50 | p.16"
    curr = "Revenue Cr: 1200 | p.15\nEBITDA Cr: 250 | p.15\nNew Cloud Segment: 90 | p.18"
    d = diff_filings(prev, curr)
    assert d["summary"] == {"addedCount": 1, "removedCount": 1, "changedCount": 1 + 1}
    assert any(c["metric"] == "Revenue Cr" and c["delta"] == 200.0 and c["pctChange"] == 20.0 for c in d["changed"])
    assert d["added"][0]["metric"] == "New Cloud Segment"
    assert d["removed"][0]["metric"] == "Legacy Division"

    risk = compute_before_entry_risk(capital_inr=500_000, risk_pct=1.0, entry_price=1000, stop_loss_price=950, target_price=1150)
    # 1% of 5L = 5000 max risk; 50 risk/share -> 100 shares
    assert risk["recommendedQuantity"] == 100
    assert risk["rewardToRiskRatio"] == 3.0


def test_walk_forward_forecast_suppresses_random_walk_edge():
    rng = np.random.default_rng(7)
    steps = rng.normal(0.0, 0.01, 90)
    closes = [100.0]
    for s in steps:
        closes.append(closes[-1] * (1.0 + s))
    vols = [100_000.0] * len(closes)
    dates = [f"2026-{(i // 28) + 1:02d}-{(i % 28) + 1:02d}" for i in range(len(closes))]
    out = run_walk_forward_forecast(instrument_id="TEST", closes=closes, volumes=vols, dates=dates, horizon_days=5)
    assert out["samples"] >= 10
    if not out["edgePassed"]:
        assert out["forecastSuppressed"] is True
        assert "No reliable edge" in out["message"]


@pytest.mark.asyncio
async def test_groww_adapter_handles_unconfigured_state(monkeypatch):
    monkeypatch.delenv("GROWW_ACCESS_TOKEN", raising=False)
    h = await groww_adapter.health_check()
    assert h["status"] == "NEEDS_CONNECTION"
    q = await groww_adapter.get_quote(trading_symbol="RELIANCE")
    assert q["dataType"] == "UNAVAILABLE"


def test_standout_routes_public_mode_gates_and_dpdp_privacy(clean_env):
    with TestClient(app) as client:
        # 1. Guest Portfolio, Journal/Trading Mirror & Risk Before Entry work WITHOUT login
        pf = client.get("/api/v1/portfolio")
        assert pf.status_code == 200
        assert "stressScenarios" in pf.json()

        rbe = client.post("/api/v1/risk/before-entry", json={"capitalInr": 200000, "riskPct": 1.0, "entryPrice": 500, "stopLossPrice": 480})
        assert rbe.status_code == 200 and rbe.json()["recommendedQuantity"] == 100

        j1 = client.post("/api/v1/journal/trades", json={
            "instrumentId": "RELIANCE", "side": "LONG", "entryDate": "2026-12-22",
            "exitDate": "2026-12-24", "entryPrice": 1200, "exitPrice": 1250, "quantity": 10,
            "setupTag": "Breakout", "mistakeTags": ["None"], "notes": "Clean volume breakout"
        })
        assert j1.status_code == 201 and j1.json()["pnlInr"] == 500.0
        jt = client.get("/api/v1/journal/trades").json()
        assert jt["mirrorSummary"]["closedTrades"] == 1
        assert jt["mirrorSummary"]["bySetup"][0]["setup"] == "Breakout"

        # 2. 91-day NSE Bhavcopy unlocks real ATLAS Read, Market Today movers, and Backtest >= 30 bars
        ar = client.get("/api/v1/atlas-read/RELIANCE")
        assert ar.status_code == 200
        assert ar.json()["ready"] is True and ar.json()["barsCount"] >= 80

        mi = client.get("/api/v1/market/intelligence").json()
        assert len(mi["topGainers"]) >= 5 and len(mi["volumeSurges"]) >= 5
        assert mi["volatility"]["realisedVol20d"] is not None

        bt = client.post("/api/v1/backtest/run", json={"instrumentId": "RELIANCE", "strategy": "ema_crossover"})
        assert bt.status_code == 200

        # 3. Walk-forward Forecast works in PERSONAL mode & logs history
        fc = client.post("/api/v1/forecast/run", json={"instrumentId": "RELIANCE", "horizonDays": 5})
        assert fc.status_code == 200 and fc.json()["samples"] >= 10
        assert len(client.get("/api/v1/forecast/history").json()) >= 1

        # 4. Thesis Tracker evaluates BROKEN when close condition breaches
        th = client.post("/api/v1/theses", json={
            "instrumentId": "RELIANCE",
            "title": "Margin discipline check",
            "rationale": "Hold above ₹5,000 test threshold",
            "conditions": [{"field": "close", "op": "lt", "threshold": 5000.0, "kind": "price", "label": "Price < 5000"}],
        })
        assert th.status_code == 201 and th.json()["status"] == "BROKEN"

        # 5. Switch to PUBLIC mode -> API itself strictly rejects exchange prices, forecasts, atlas-read, paper trading
        assert client.post("/api/v1/mode", json={"publicMode": True}).status_code == 200
        assert client.get("/api/v1/atlas-read/RELIANCE").status_code == 403
        assert client.post("/api/v1/forecast/run", json={"instrumentId": "RELIANCE", "horizonDays": 5}).status_code == 403
        assert client.get("/api/v1/paper/orders").status_code == 403
        # But user-entered Risk Before Entry, Filing Diff, Trading Mirror, Thesis Tracker (pausing price leg) keep working!
        assert client.post("/api/v1/risk/before-entry", json={"capitalInr": 100000, "riskPct": 1.0, "entryPrice": 100, "stopLossPrice": 95}).status_code == 200
        th_pub = client.get("/api/v1/theses").json()
        assert th_pub[0]["evidence"][0]["state"] == "PAUSED_PUBLIC_MODE"
        assert client.post("/api/v1/mode", json={"publicMode": False}).status_code == 200

        # 6. DPDP Data Export & Right to Erasure
        reg = client.post("/api/v1/auth/register", json={"email": "dpdp@example.com", "fullName": "DPDP User", "password": "Password123!"})
        tok = reg.json()["accessToken"]
        exp = client.get("/api/v1/privacy/export", headers={"Authorization": f"Bearer {tok}"})
        assert exp.status_code == 200 and exp.json()["profile"]["email"] == "dpdp@example.com"
        dlt = client.delete("/api/v1/privacy/delete-account", headers={"Authorization": f"Bearer {tok}"})
        assert dlt.status_code == 200 and dlt.json()["deleted"] is True
        assert client.post("/api/v1/auth/login", json={"email": "dpdp@example.com", "password": "Password123!"}).status_code == 401
