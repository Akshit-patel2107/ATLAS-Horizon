import pytest
from fastapi.testclient import TestClient

from atlas_api.core.config import get_settings
from atlas_api.core.security import rate_limiter
from atlas_api.main import app
from atlas_infra.database.session import reset_engine


@pytest.fixture
def isolated_app(tmp_path, monkeypatch):
    db_file = tmp_path / "sec_test.db"
    duck_file = tmp_path / "sec_market.duckdb"
    pq_dir = tmp_path / "parquet"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("ATLAS_DUCKDB_PATH", str(duck_file))
    monkeypatch.setenv("ATLAS_PARQUET_DIR", str(pq_dir))
    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()
    yield
    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()


def test_rate_limit_enforced(isolated_app, monkeypatch):
    monkeypatch.setenv("ATLAS_RATE_LIMIT_REQUESTS", "3")
    get_settings.cache_clear()
    with TestClient(app) as client:
        for _ in range(3):
            assert client.get("/api/v1/health").status_code == 200
        blocked = client.get("/api/v1/health")
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers


def test_paper_trading_scanner_fundamentals_and_market_intel(isolated_app):
    with TestClient(app) as client:
        # Market intelligence from real historical NSE CSVs
        mi = client.get("/api/v1/market/intelligence")
        assert mi.status_code == 200
        mid = mi.json()
        assert len(mid["sectors"]) >= 11
        assert mid["breadth"]["universeSize"] >= 15
        assert mid["volatility"]["indiaVix"] is not None

        # Opportunity Radar nested AND/OR
        rad = client.post(
            "/api/v1/scanners/run",
            json={"conditionTree": {"logic": "AND", "conditions": [{"field": "price", "op": "gt", "value": 100}]}},
        )
        assert rad.status_code == 200
        assert rad.json()["count"] >= 1
        first_hit = rad.json()["hits"][0]
        assert "invalidationCondition" in first_hit

        # Fundamentals honesty & ratio calculation
        f_unavail = client.get("/api/v1/fundamentals/NSE:EQ:RELIANCE")
        assert f_unavail.status_code == 200
        assert f_unavail.json()["status"] == "UNAVAILABLE"

        f_comp = client.post(
            "/api/v1/fundamentals/compute",
            json={
                "instrumentId": "NSE:EQ:RELIANCE",
                "basis": "CONSOLIDATED",
                "period": "FY26",
                "source": "User Test Import",
                "publishedDate": "2026-05-01",
                "revenueCr": 1000.0,
                "operatingProfitCr": 200.0,
                "netProfitCr": 120.0,
                "ebitdaCr": 250.0,
                "interestExpenseCr": 20.0,
                "totalDebtCr": 300.0,
                "equityCr": 600.0,
                "capitalEmployedCr": 900.0,
                "operatingCashFlowCr": 180.0,
                "capexCr": 60.0,
                "currentAssetsCr": 400.0,
                "currentLiabilitiesCr": 250.0,
                "sharesCrores": 10.0,
                "marketPrice": 240.0,
                "dividendPerShare": 4.8,
            },
        )
        assert f_comp.status_code == 200
        ratios = f_comp.json()["ratios"]
        assert ratios["eps"] == 12.0
        assert ratios["peRatio"] == 20.0
        assert ratios["roePct"] == 20.0
        assert ratios["freeCashFlowCr"] == 120.0

        # Paper trading clearly labelled SIMULATED
        reg = client.post("/api/v1/auth/register", json={"email": "trader@example.com", "fullName": "Trader", "password": "Password123!"})
        tok = reg.json()["accessToken"]
        ord_res = client.post(
            "/api/v1/paper/orders",
            headers={"Authorization": f"Bearer {tok}"},
            json={"instrumentId": "NSE:EQ:RELIANCE", "side": "BUY", "orderType": "MARKET", "quantity": 10},
        )
        assert ord_res.status_code == 201
        od = ord_res.json()
        assert od["dataType"] == "SIMULATED"
        assert od["status"] == "FILLED"


def test_option_chain_and_fundamentals_csv_imports(isolated_app):
    with TestClient(app) as client:
        opt_res = client.post("/api/v1/derivatives/load-sample")
        assert opt_res.status_code == 200
        opt_data = opt_res.json()
        assert opt_data["dataType"] == "HISTORICAL"
        assert opt_data["pcrOi"] > 0
        assert opt_data["maxPain"] > 0
        assert len(opt_data["strikes"]) >= 6

        fund_res = client.post("/api/v1/fundamentals/load-sample")
        assert fund_res.status_code == 200
        fund_data = fund_res.json()
        assert fund_data["count"] == 2
        bases = {r["basis"] for r in fund_data["records"]}
        assert bases == {"CONSOLIDATED", "STANDALONE"}


def test_watchlist_and_alerts_user_isolation(isolated_app):
    with TestClient(app) as client:
        u1 = client.post("/api/v1/auth/register", json={"email": "wl1@example.com", "fullName": "U1", "password": "Password123!"}).json()["accessToken"]
        u2 = client.post("/api/v1/auth/register", json={"email": "wl2@example.com", "fullName": "U2", "password": "Password123!"}).json()["accessToken"]

        w1 = client.post("/api/v1/watchlist", headers={"Authorization": f"Bearer {u1}"}, json={"instrumentId": "NSE:IDX:NIFTY50"})
        assert w1.status_code == 201
        wid = w1.json()["id"]

        a1 = client.post("/api/v1/alerts", headers={"Authorization": f"Bearer {u1}"}, json={"instrumentId": "NSE:IDX:NIFTY50", "condition": "ABOVE", "targetPrice": 1000.0})
        assert a1.status_code == 201

        assert len(client.get("/api/v1/watchlist", headers={"Authorization": f"Bearer {u1}"}).json()) == 1
        assert len(client.get("/api/v1/watchlist", headers={"Authorization": f"Bearer {u2}"}).json()) == 0
        assert client.delete(f"/api/v1/watchlist/{wid}", headers={"Authorization": f"Bearer {u2}"}).status_code == 404

        u1_alerts = client.get("/api/v1/alerts", headers={"Authorization": f"Bearer {u1}"}).json()
        assert len(u1_alerts) == 1
        assert u1_alerts[0]["triggered"] is True
        assert len(client.get("/api/v1/alerts", headers={"Authorization": f"Bearer {u2}"}).json()) == 0

