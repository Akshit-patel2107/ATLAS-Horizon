from datetime import datetime, timezone
from typing import Iterable, Optional
from atlas_api.schemas import CandlePayload, DataQualityReport, MarketDataPoint, Quality, QualityIssue


class DataQualityEngine:
    """Validates OHLCV series and multi-provider quotes for integrity and freshness."""

    def validate_candles(
        self,
        instrument_id: str,
        candles: list[CandlePayload],
        *,
        allow_zero_volume: bool = False,
        max_single_bar_jump_pct: float = 20.0,
    ) -> tuple[list[CandlePayload], DataQualityReport]:
        issues: list[QualityIssue] = []
        seen_ts: set[str] = set()
        cleaned: list[CandlePayload] = []
        prev_ts: Optional[datetime] = None
        prev_close: Optional[float] = None
        now_utc = datetime.now(timezone.utc)

        for idx, c in enumerate(candles):
            # 1. Timestamp parse & future check
            try:
                dt = datetime.fromisoformat(c.timestamp.replace("Z", "+00:00"))
            except ValueError:
                issues.append(QualityIssue(code="INVALID_TIMESTAMP", severity="ERROR", message=f"Row {idx} invalid timestamp", timestamp=c.timestamp))
                continue

            if dt > now_utc + (now_utc - now_utc) and (dt - now_utc).total_seconds() > 86400:
                issues.append(QualityIssue(code="FUTURE_TIMESTAMP", severity="ERROR", message=f"Timestamp in future: {c.timestamp}", timestamp=c.timestamp))
                continue

            # 2. Duplicate check
            if c.timestamp in seen_ts:
                issues.append(QualityIssue(code="DUPLICATE_CANDLE", severity="WARN", message=f"Duplicate timestamp {c.timestamp}", timestamp=c.timestamp))
                continue
            seen_ts.add(c.timestamp)

            # 3. Out-of-order check
            if prev_ts is not None and dt < prev_ts:
                issues.append(QualityIssue(code="OUT_OF_ORDER", severity="WARN", message=f"Out-of-order candle {c.timestamp}", timestamp=c.timestamp))

            # 4. OHLC validity check
            if min(c.open, c.high, c.low, c.close) <= 0:
                issues.append(QualityIssue(code="NON_POSITIVE_PRICE", severity="ERROR", message=f"Non-positive price at {c.timestamp}", timestamp=c.timestamp))
                continue
            if c.high < max(c.open, c.close, c.low) or c.low > min(c.open, c.close, c.high):
                issues.append(QualityIssue(code="INVALID_OHLC", severity="ERROR", message=f"OHLC envelope violated at {c.timestamp}", timestamp=c.timestamp))
                continue

            # 5. Volume check
            if c.volume < 0:
                issues.append(QualityIssue(code="NEGATIVE_VOLUME", severity="ERROR", message=f"Negative volume at {c.timestamp}", timestamp=c.timestamp))
                continue
            if c.volume == 0 and not allow_zero_volume:
                issues.append(QualityIssue(code="MISSING_VOLUME", severity="INFO", message=f"Zero volume reported at {c.timestamp}", timestamp=c.timestamp))

            # 6. Abnormal price jump check
            if prev_close and prev_close > 0:
                jump_pct = abs(c.close - prev_close) / prev_close * 100.0
                if jump_pct > max_single_bar_jump_pct:
                    issues.append(QualityIssue(code="ABNORMAL_JUMP", severity="WARN", message=f"Single-bar jump {jump_pct:.2f}% at {c.timestamp}", timestamp=c.timestamp))

            # 7. Missing daily gap heuristic (> 5 calendar days between daily bars)
            if prev_ts is not None:
                gap_days = (dt - prev_ts).total_seconds() / 86400.0
                if 5.0 < gap_days < 40.0:
                    issues.append(QualityIssue(code="MISSING_BAR_GAP", severity="INFO", message=f"{gap_days:.1f}d gap before {c.timestamp}", timestamp=c.timestamp))

            cleaned.append(c)
            prev_ts = dt
            prev_close = c.close

        cleaned.sort(key=lambda x: x.timestamp)
        has_errors = any(i.severity == "ERROR" for i in issues)
        has_warns = any(i.severity == "WARN" for i in issues)
        quality: Quality = "UNVERIFIED" if has_errors and len(cleaned) == 0 else ("PARTIAL" if (has_errors or has_warns) else "VERIFIED")
        report = DataQualityReport(
            instrumentId=instrument_id,
            totalRecords=len(candles),
            validRecords=len(cleaned),
            issues=issues,
            quality=quality,
        )
        return cleaned, report

    def check_provider_disagreement(self, a: MarketDataPoint, b: MarketDataPoint, threshold_pct: float = 2.0) -> Optional[QualityIssue]:
        pa = getattr(a.payload, "lastPrice", None)
        pb = getattr(b.payload, "lastPrice", None)
        if pa is None or pb is None or pa <= 0:
            return None
        diff_pct = abs(pa - pb) / pa * 100.0
        if diff_pct > threshold_pct:
            return QualityIssue(
                code="PROVIDER_DISAGREEMENT",
                severity="WARN",
                message=f"{a.source} ({pa}) vs {b.source} ({pb}) differ by {diff_pct:.2f}%",
                timestamp=a.timestamp,
            )
        return None


data_quality_engine = DataQualityEngine()
