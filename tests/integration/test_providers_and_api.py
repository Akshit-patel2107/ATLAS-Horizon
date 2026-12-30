from unittest.mock import AsyncMock, patch
import pytest
from fastapi.testclient import TestClient

from atlas_api.core.config import get_settings
from atlas_api.core.security import decrypt_secret, rate_limiter
from atlas_api.main import app
from atlas_infra.database.models import BrokerCredential
from atlas_infra.database.session import get_session_factory, reset_engine
from atlas_providers.csv.provider import CSVHistoricalProvider
from atlas_providers.public.provider import PublicDelayedProvider
from atlas_providers.synthetic.provider import SyntheticProvider
from sqlalchemy import select


@pytest.fixture
def isolated_env(tmp_path, monkeypatch):
    db_file = tmp_path / "test_atlas.db"
    duck_file = tmp_path / "test_market.duckdb"
    pq_dir = tmp_path / "parquet"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("ATLAS_DUCKDB_PATH", str(duck_file))
    monkeypatch.setenv("ATLAS_PARQUET_DIR", str(pq_dir))
    monkeypatch.setenv("ATLAS_SIMULATE_STALE_PROVIDER", "false")
    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()
    yield
    get_settings.cache_clear()
    reset_engine()


@pytest.mark.asyncio
async def test_all_providers_pass_shared_contract():
    sample_chart = {
        "meta": {"chartPreviousClose": 25000.0},
        "timestamp": [1798515900, 1798602300],
        "indicators": {
            "quote": [
                {
                    "open": [25100.0, 25200.0],
                    "high": [25250.0, 25300.0],
                    "low": [25050.0, 25150.0],
                    "close": [25200.0, 25275.0],
                    "volume": [100000, 120000],
                }
            ]
        },
    }
    providers = [SyntheticProvider(), CSVHistoricalProvider()]
    for prov in providers:
        q = await prov.get_quote("NSE:IDX:NIFTY50")
        assert q.instrumentId == "NSE:IDX:NIFTY50"
        assert q.dataType in ("SIMULATED", "HISTORICAL")
        candles = await prov.get_historical_data("NSE:IDX:NIFTY50", "1d")
        assert len(candles) >= 30
        h = await prov.health_check()
        assert h.status == "OK"
        insts = await prov.get_instruments()
        assert len(insts) > 10

    pub = PublicDelayedProvider()
    with patch.object(pub, "_fetch_chart", new=AsyncMock(return_value=sample_chart)):
        q = await pub.get_quote("NSE:IDX:NIFTY50")
        assert q.dataType == "DELAYED"
        assert q.freshness == "FRESH"
        candles = await pub.get_historical_data("NSE:IDX:NIFTY50", "1d")
        assert len(candles) == 2


def test_stale_provider_never_claims_live(isolated_env, monkeypatch):
    monkeypatch.setenv("ATLAS_SIMULATE_STALE_PROVIDER", "true")
    get_settings.cache_clear()
    with TestClient(app) as client:
        r = client.get("/api/v1/market/quote/NSE:IDX:NIFTY50")
        assert r.status_code == 200
        data = r.json()
        assert data["freshness"] == "STALE"
        assert data["dataType"] != "LIVE"


def test_portfolio_and_broker_cross_user_isolation_and_encryption(isolated_env):
    with TestClient(app) as client:
        reg_a = client.post("/api/v1/auth/register", json={"email": "alice@example.com", "fullName": "Alice", "password": "Password123!"})
        reg_b = client.post("/api/v1/auth/register", json={"email": "bob@example.com", "fullName": "Bob", "password": "Password123!"})
        assert reg_a.status_code == 201 and reg_b.status_code == 201
        tok_a = reg_a.json()["accessToken"]
        tok_b = reg_b.json()["accessToken"]

        # Alice adds a holding & broker credential
        h_resp = client.post(
            "/api/v1/portfolio/holdings",
            headers={"Authorization": f"Bearer {tok_a}"},
            json={"instrumentId": "NSE:EQ:RELIANCE", "quantity": 10, "averagePrice": 1200.0},
        )
        assert h_resp.status_code == 201
        hid = h_resp.json()["id"]

        b_resp = client.post(
            "/api/v1/broker/credentials",
            headers={"Authorization": f"Bearer {tok_a}"},
            json={"brokerName": "zerodha", "apiKey": "SECRET_KEY_12345", "accessToken": "TOKEN_XYZ_999"},
        )
        assert b_resp.status_code == 201
        assert "SECRET_KEY_12345" not in b_resp.text

        # Bob cannot see Alice's holdings or delete them, nor see Alice's broker credentials
        bob_pf = client.get("/api/v1/portfolio", headers={"Authorization": f"Bearer {tok_b}"}).json()
        assert len(bob_pf["holdings"]) == 0
        del_attempt = client.delete(f"/api/v1/portfolio/holdings/{hid}", headers={"Authorization": f"Bearer {tok_b}"})
        assert del_attempt.status_code == 404
        bob_creds = client.get("/api/v1/broker/credentials", headers={"Authorization": f"Bearer {tok_b}"}).json()
        assert len(bob_creds) == 0


@pytest.mark.asyncio
async def test_broker_secret_encrypted_in_db(isolated_env):
    with TestClient(app) as client:
        reg = client.post("/api/v1/auth/register", json={"email": "enc@example.com", "fullName": "Enc", "password": "Password123!"})
        tok = reg.json()["accessToken"]
        client.post(
            "/api/v1/broker/credentials",
            headers={"Authorization": f"Bearer {tok}"},
            json={"brokerName": "upstox", "apiKey": "PLAIN_API_KEY_TEST", "accessToken": "PLAIN_TOKEN_TEST"},
        )
        factory = get_session_factory()
        async with factory() as session:
            row = (await session.execute(select(BrokerCredential))).scalar_one()
            assert row.encrypted_api_key != "PLAIN_API_KEY_TEST"
            assert decrypt_secret(row.encrypted_api_key) == "PLAIN_API_KEY_TEST"


def test_ai_honesty_tools_and_multilingual(isolated_env):
    with TestClient(app) as client:
        # 1. Unavailable ticker must NOT fabricate numbers
        r_unk = client.post("/api/v1/ai/query", json={"query": "Analyse FAKECORPXYZ for a positional trade"})
        assert r_unk.status_code == 200
        d_unk = r_unk.json()
        assert any(b.get("dataStatus") == "UNAVAILABLE" for b in d_unk["blocks"])

        # 2. Calculation query must invoke deterministic tool and match output
        r_tech = client.post("/api/v1/ai/query", json={"query": "Analyse RELIANCE for a positional trade"})
        assert r_tech.status_code == 200
        d_tech = r_tech.json()
        assert any(t["tool"] == "compute_all_indicators" for t in d_tech["toolCalls"])
        ind_tool = next(t for t in d_tech["toolCalls"] if t["tool"] == "compute_all_indicators")
        rsi_str = f"{ind_tool['outputSummary']['rsi14']:.2f}"
        assert any(rsi_str in b["text"] for b in d_tech["blocks"])

        # 3. Multilingual query (Hindi)
        r_hi = client.post("/api/v1/ai/query", json={"query": "आज बाजार क्यों गिर रहा है?", "language": "hi"})
        assert r_hi.status_code == 200
        assert r_hi.json()["language"] == "hi"
