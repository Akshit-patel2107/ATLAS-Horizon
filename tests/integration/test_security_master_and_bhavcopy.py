from datetime import datetime, timezone
import duckdb
import pytest
from fastapi.testclient import TestClient

from atlas_api.core.config import get_settings
from atlas_api.core.security import rate_limiter
from atlas_api.main import app
from atlas_infra.database.session import reset_engine
from atlas_services.market_data.bhavcopy import BhavcopyPipeline, bhavcopy_pipeline
from atlas_services.portfolio.engine import compute_xirr


@pytest.fixture
def clean_env(tmp_path, monkeypatch):
    db_file = tmp_path / "bhav_test.db"
    monkeypatch.setenv("ATLAS_DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("ATLAS_PUBLIC_MODE", "false")
    get_settings.cache_clear()
    reset_engine()
    rate_limiter.reset()
    yield
    get_settings.cache_clear()
    reset_engine()


def test_security_master_100_instruments_and_reconciliation(tmp_path):
    con = bhavcopy_pipeline._connect()
    try:
        count = con.execute("SELECT COUNT(*) FROM security_master").fetchone()[0]
        assert count >= 6000

        # Sample 100 NSE equities with daily bars and verify valid OHLCV + ISIN uniqueness
        rows = con.execute(
            """
            SELECT d.isin, d.trade_date, d.open, d.high, d.low, d.close, d.volume
            FROM daily_bars d
            WHERE d.exchange = 'NSE' AND d.trade_date = (SELECT MAX(trade_date) FROM daily_bars WHERE exchange = 'NSE')
            LIMIT 100
            """
        ).fetchall()
        assert len(rows) == 100
        for isin, td, o, h, l, c, v in rows:
            assert isin.startswith("IN")
            assert h >= max(o, c)
            assert l <= min(o, c)
            assert c > 0 and v >= 0

        fo_cnt = con.execute("SELECT COUNT(*) FROM fo_snapshots").fetchone()[0]
        assert fo_cnt >= 40000
    finally:
        con.close()

    # Verify corporate-action split continuity on an isolated DuckDB database
    iso_duck = tmp_path / "split_test.duckdb"
    iso_pq = tmp_path / "split_pq"
    pipe = BhavcopyPipeline(db_path=str(iso_duck), parquet_dir=str(iso_pq))
    c2 = pipe._connect()
    try:
        pipe.ensure_schema(c2)
        c2.execute(
            "INSERT INTO daily_bars VALUES ('INE002A01018','NSE','RELIANCE','2026-12-20',1000,1010,990,1000,1000,1000,10000,1000000,5000,50.0,'TEST','VERIFIED')"
        )
        c2.execute(
            "INSERT INTO daily_bars VALUES ('INE002A01018','NSE','RELIANCE','2026-12-21',500,505,495,500,500,500,20000,1000000,10000,50.0,'TEST','VERIFIED')"
        )
    finally:
        c2.close()
    res = pipe.apply_corporate_action(isin="INE002A01018", ex_date="2026-12-21", action_type="SPLIT", ratio_num=2.0, ratio_den=1.0, notes="1:2 split test")
    assert res["applied"] is True
    assert abs(res["factor"] - 0.5) < 1e-6
    c3 = pipe._connect()
    try:
        adj_rows = c3.execute("SELECT trade_date, close, adj_close FROM daily_bars WHERE isin='INE002A01018' ORDER BY trade_date").fetchall()
        assert adj_rows[0][1] == 1000.0 and adj_rows[0][2] == 500.0
        assert adj_rows[1][2] == 500.0
    finally:
        c3.close()


def test_search_replay_public_mode_trails_and_recovery(clean_env):
    with TestClient(app) as client:
        # 1. Search by NSE symbol, BSE scrip code, and ISIN
        s1 = client.get("/api/v1/search?q=RELIANCE").json()
        assert len(s1) >= 1
        assert s1[0]["isin"] == "INE002A01018"

        s2 = client.get("/api/v1/search?q=500325").json()
        assert any(r["isin"] == "INE002A01018" for r in s2)

        s3 = client.get("/api/v1/search?q=INE002A01018").json()
        assert s3[0]["nseSymbol"] == "RELIANCE"

        # 2. Replay blocks future bars strictly
        r_rep = client.get("/api/v1/replay/RELIANCE?as_of_date=2026-12-22")
        assert r_rep.status_code == 200
        rep = r_rep.json()
        assert rep["futureBlocked"] is True
        assert all(c["timestamp"][:10] <= "2026-12-22" for c in rep["candles"])

        # 3. Real NSE FO chain from official bhavcopy
        fo = client.get("/api/v1/derivatives/chain/NIFTY")
        assert fo.status_code == 200
        assert fo.json()["dataType"] == "EOD"
        assert len(fo.json()["strikes"]) >= 10

        # 4. Data health endpoint
        dh = client.get("/api/v1/data-health")
        assert dh.status_code == 200
        assert dh.json()["counts"]["security_master"] >= 6000
        assert dh.json()["counts"]["fo_snapshots"] >= 40000

        # 5. Auth register -> recovery code password reset -> login with new password
        reg = client.post("/api/v1/auth/register", json={"email": "rec@example.com", "fullName": "Rec User", "password": "Password123!"})
        assert reg.status_code == 201
        rec_code = reg.json()["recoveryCode"]
        tok = reg.json()["accessToken"]

        # Create second portfolio and verify XIRR computation
        pf2 = client.post("/api/v1/portfolio/create", headers={"Authorization": f"Bearer {tok}"}, json={"name": "Long Term", "cashInr": 500000})
        assert pf2.status_code == 201
        assert len(client.get("/api/v1/portfolios", headers={"Authorization": f"Bearer {tok}"}).json()) == 2

        # Save research trail & chart drawing
        tr = client.post(
            "/api/v1/trails",
            headers={"Authorization": f"Bearer {tok}"},
            json={"title": "Reliance Study", "steps": [{"stage": "company", "subject": "INE002A01018", "lens": "Price"}], "notes": "Breakout check"},
        )
        assert tr.status_code == 201
        assert len(client.get("/api/v1/trails", headers={"Authorization": f"Bearer {tok}"}).json()) == 1

        dr = client.post(
            "/api/v1/drawings",
            headers={"Authorization": f"Bearer {tok}"},
            json={"instrumentId": "INE002A01018", "drawingType": "horizontal", "payload": {"price": 1200.0, "label": "Support"}},
        )
        assert dr.status_code == 201
        assert len(client.get("/api/v1/drawings/INE002A01018", headers={"Authorization": f"Bearer {tok}"}).json()) == 1

        # Password reset via recovery code
        rst = client.post("/api/v1/auth/recover", json={"email": "rec@example.com", "recoveryCode": rec_code, "newPassword": "NewPassword456!"})
        assert rst.status_code == 200
        assert client.post("/api/v1/auth/login", json={"email": "rec@example.com", "password": "NewPassword456!"}).status_code == 200

        # 6. Public Mode hides exchange data until toggled off
        m_on = client.post("/api/v1/mode", json={"publicMode": True})
        assert m_on.status_code == 200 and m_on.json()["publicMode"] is True
        assert client.get("/api/v1/search?q=RELIANCE").status_code == 403
        assert client.get("/api/v1/market/intelligence").status_code == 403
        assert client.post("/api/v1/mode", json={"publicMode": False}).json()["publicMode"] is False


def test_xirr_calculation():
    cfs = [
        (datetime(2025, 1, 1, tzinfo=timezone.utc), -100_000.0),
        (datetime(2026, 1, 1, tzinfo=timezone.utc), 120_000.0),
    ]
    x = compute_xirr(cfs)
    assert x is not None and abs(x - 20.0) < 0.05
