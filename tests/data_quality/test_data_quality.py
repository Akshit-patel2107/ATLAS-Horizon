from atlas_api.schemas import CandlePayload
from atlas_services.market_data.quality import data_quality_engine


def test_data_quality_catches_injected_defects():
    candles = [
        CandlePayload(timestamp="2026-12-20T03:45:00+00:00", timestampIst="2026-12-20T09:15:00+05:30", open=100, high=105, low=98, close=104, volume=1000),
        # Duplicate timestamp
        CandlePayload(timestamp="2026-12-20T03:45:00+00:00", timestampIst="2026-12-20T09:15:00+05:30", open=100, high=105, low=98, close=104, volume=1000),
        # Invalid OHLC (high < close)
        CandlePayload(timestamp="2026-12-21T03:45:00+00:00", timestampIst="2026-12-21T09:15:00+05:30", open=100, high=101, low=98, close=110, volume=1000),
        # Future timestamp
        CandlePayload(timestamp="2099-01-01T00:00:00+00:00", timestampIst="2099-01-01T05:30:00+05:30", open=100, high=105, low=98, close=104, volume=1000),
        # Abnormal jump > 20%
        CandlePayload(timestamp="2026-12-22T03:45:00+00:00", timestampIst="2026-12-22T09:15:00+05:30", open=150, high=155, low=148, close=152, volume=1000),
    ]
    cleaned, report = data_quality_engine.validate_candles("TEST:EQ:ABC", candles)
    codes = {i.code for i in report.issues}
    assert "DUPLICATE_CANDLE" in codes
    assert "INVALID_OHLC" in codes
    assert "FUTURE_TIMESTAMP" in codes
    assert "ABNORMAL_JUMP" in codes
    assert report.quality == "PARTIAL"
    assert len(cleaned) == 2
