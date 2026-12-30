from datetime import datetime, timezone
from typing import AsyncIterator, Optional

from atlas_api.core.config import get_settings
from atlas_api.schemas import (
    CandlePayload,
    InstrumentSchema,
    MarketDataPoint,
    ProviderHealth,
    QuotePayload,
)
from atlas_providers.base.interface import MarketDataProvider, compute_freshness
from atlas_services.instruments.registry import instrument_registry
from atlas_services.market_data.bhavcopy import bhavcopy_pipeline


class BhavcopyEODProvider(MarketDataProvider):
    """
    Official NSE & BSE EOD Bhavcopy provider backed by DuckDB + Parquet.
    Keyed by ISIN (and NSE/BSE symbol/code). Tagged EOD (never LIVE).
    """

    name = "bhavcopy"
    data_type = "EOD"
    entitlement = "PERSONAL_MODE_EOD_BHAVCOPY"
    is_private_only = True

    def __init__(self, force_stale: Optional[bool] = None):
        self._force_stale = force_stale
        self._subscriptions: set[str] = set()

    def _is_stale(self) -> bool:
        if self._force_stale is not None:
            return self._force_stale
        return get_settings().simulate_stale_provider

    def _fetch_bars(self, identifier: str, adjusted: bool = True) -> tuple[dict, list[dict]]:
        rec = instrument_registry.get(identifier)
        if not rec:
            raise KeyError(f"Unknown instrument: {identifier}")
        isin = rec["isin"]
        con = bhavcopy_pipeline._connect()
        try:
            bhavcopy_pipeline.ensure_schema(con)
            if rec["instrumentType"] == "IDX":
                rows = con.execute(
                    """
                    SELECT trade_date, open, high, low, close, volume, source, points_change, change_pct, pe, pb, div_yield
                    FROM index_bars WHERE index_id = ? ORDER BY trade_date ASC
                    """,
                    [isin],
                ).fetchall()
                bars = [
                    {
                        "trade_date": r[0],
                        "open": float(r[1]),
                        "high": float(r[2]),
                        "low": float(r[3]),
                        "close": float(r[4]),
                        "adj_close": float(r[4]),
                        "prev_close": float(r[4]) - float(r[7] or 0.0),
                        "volume": int(r[5] or 0),
                        "source": r[6],
                        "change_pct": float(r[8] or 0.0),
                        "pe": r[9],
                        "pb": r[10],
                        "div_yield": r[11],
                        "deliv_qty": 0,
                        "deliv_pct": 0.0,
                    }
                    for r in rows
                ]
            else:
                rows = con.execute(
                    """
                    SELECT trade_date, open, high, low, close, adj_close, prev_close, volume, deliv_qty, deliv_pct, source
                    FROM daily_bars WHERE isin = ? AND exchange = 'NSE' ORDER BY trade_date ASC
                    """,
                    [isin],
                ).fetchall()
                if not rows:
                    rows = con.execute(
                        """
                        SELECT trade_date, open, high, low, close, adj_close, prev_close, volume, deliv_qty, deliv_pct, source
                        FROM daily_bars WHERE isin = ? ORDER BY trade_date ASC
                        """,
                        [isin],
                    ).fetchall()
                bars = [
                    {
                        "trade_date": r[0],
                        "open": float(r[1]),
                        "high": float(r[2]),
                        "low": float(r[3]),
                        "close": float(r[5] if adjusted else r[4]),
                        "raw_close": float(r[4]),
                        "prev_close": float(r[6] or r[4]),
                        "volume": int(r[7] or 0),
                        "deliv_qty": int(r[8] or 0),
                        "deliv_pct": float(r[9] or 0.0),
                        "source": r[10],
                    }
                    for r in rows
                ]
            return rec, bars
        finally:
            con.close()

    async def get_quote(self, instrument_id: str) -> MarketDataPoint[QuotePayload]:
        rec, bars = self._fetch_bars(instrument_id)
        if not bars:
            raise ValueError(f"No EOD bhavcopy bars available for {instrument_id}")
        last = bars[-1]
        prev_close = bars[-2]["close"] if len(bars) >= 2 else (last.get("prev_close") or last["close"])
        chg = round(last["close"] - prev_close, 4)
        chg_pct = round(last.get("change_pct") if "change_pct" in last else ((chg / prev_close) * 100.0 if prev_close else 0.0), 2)
        ts_iso = f"{last['trade_date']}T10:00:00+00:00"
        return MarketDataPoint(
            instrumentId=rec["isin"],
            exchange="NSE" if (rec.get("nseSymbol") or rec["instrumentType"] == "IDX") else "BSE",
            timestamp=ts_iso,
            receivedAt=datetime.now(timezone.utc).isoformat(),
            source=last["source"],
            dataType="EOD",
            freshness=compute_freshness(self._is_stale()),
            quality="VERIFIED",
            entitlement=self.entitlement,
            currency="INR",
            payload=QuotePayload(
                lastPrice=round(last["close"], 4),
                open=round(last["open"], 4),
                high=round(last["high"], 4),
                low=round(last["low"], 4),
                previousClose=round(prev_close, 4),
                change=chg,
                changePercent=chg_pct,
                volume=int(last["volume"]),
            ),
        )

    async def get_quotes(self, instrument_ids: list[str]) -> list[MarketDataPoint[QuotePayload]]:
        return [await self.get_quote(i) for i in instrument_ids]

    async def get_historical_data(
        self,
        instrument_id: str,
        timeframe: str = "1d",
        from_ts: Optional[str] = None,
        to_ts: Optional[str] = None,
        adjusted: bool = True,
    ) -> list[MarketDataPoint[CandlePayload]]:
        rec, bars = self._fetch_bars(instrument_id, adjusted=adjusted)
        now_iso = datetime.now(timezone.utc).isoformat()
        exch = "NSE" if (rec.get("nseSymbol") or rec["instrumentType"] == "IDX") else "BSE"
        out: list[MarketDataPoint[CandlePayload]] = []
        for b in bars:
            ts_utc = f"{b['trade_date']}T10:00:00+00:00"
            ts_ist = f"{b['trade_date']}T15:30:00+05:30"
            if from_ts and ts_utc < from_ts:
                continue
            if to_ts and ts_utc > to_ts:
                continue
            out.append(
                MarketDataPoint(
                    instrumentId=rec["isin"],
                    exchange=exch,
                    timestamp=ts_utc,
                    receivedAt=now_iso,
                    source=b["source"],
                    dataType="EOD",
                    freshness=compute_freshness(self._is_stale()),
                    quality="VERIFIED",
                    entitlement=self.entitlement,
                    currency="INR",
                    timeframe=timeframe,
                    payload=CandlePayload(
                        timestamp=ts_utc,
                        timestampIst=ts_ist,
                        open=b["open"],
                        high=b["high"],
                        low=b["low"],
                        close=b["close"],
                        volume=b["volume"],
                    ),
                )
            )
        return out

    async def get_instruments(self) -> list[InstrumentSchema]:
        return instrument_registry.list_all(limit=250)

    async def get_market_status(self) -> dict:
        return {
            "exchange": "NSE/BSE",
            "status": "EOD_BHAVCOPY",
            "dataType": "EOD",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "note": "Official NSE & BSE UDiFF EOD Bhavcopy Archive (Personal Mode)",
        }

    async def get_option_chain(self, underlying: str, expiry: Optional[str] = None) -> dict:
        from atlas_services.derivatives.engine import black_scholes, compute_max_pain, implied_volatility
        rec = instrument_registry.get(underlying)
        sym = (rec.get("nseSymbol") if rec else None) or "NIFTY"
        if "NIFTY 50" in (rec.get("name") or "").upper() or sym == "NIFTY50":
            sym = "NIFTY"
        elif "BANK" in (rec.get("name") or "").upper():
            sym = "BANKNIFTY"

        con = bhavcopy_pipeline._connect()
        try:
            bhavcopy_pipeline.ensure_schema(con)
            expiries = [r[0] for r in con.execute("SELECT DISTINCT expiry FROM fo_snapshots WHERE symbol = ? AND option_type IN ('CE','PE') ORDER BY expiry ASC", [sym]).fetchall()]
            if not expiries:
                raise KeyError(f"No NSE FO option contracts found for {sym}")
            target_exp = expiry if (expiry and expiry in expiries) else expiries[0]
            rows_raw = con.execute(
                """
                SELECT strike, option_type, close, oi, oi_change, volume, underlying_price, trad_dt, source
                FROM fo_snapshots
                WHERE symbol = ? AND expiry = ? AND option_type IN ('CE','PE')
                ORDER BY strike ASC
                """,
                [sym, target_exp],
            ).fetchall()
        finally:
            con.close()

        from collections import defaultdict
        by_k: dict[float, dict] = defaultdict(dict)
        spot = 0.0
        trad_dt = "2026-12-29"
        source = "NSE UDiFF FO Bhavcopy"
        for k, ot, cl, oi, oic, vol, und, tdt, src in rows_raw:
            spot = und or spot
            trad_dt = tdt or trad_dt
            source = src or source
            by_k[float(k)][ot] = {"close": float(cl), "oi": int(oi), "oi_change": int(oic), "volume": int(vol)}

        strikes_sorted = sorted(by_k.keys())
        # Compute real days to expiry from trad_dt -> target_exp
        try:
            d_tr = datetime.strptime(trad_dt, "%Y-%m-%d").date()
            d_exp = datetime.strptime(target_exp, "%Y-%m-%d").date()
            dte_days = max(1, (d_exp - d_tr).days)
        except ValueError:
            dte_days = 7
        t_years = dte_days / 365.0

        atm_idx = min(range(len(strikes_sorted)), key=lambda i: abs(strikes_sorted[i] - spot)) if strikes_sorted else 0
        window = strikes_sorted[max(0, atm_idx - 8) : atm_idx + 9]

        # Estimate implied synthetic forward at ATM via Put-Call Parity: F = K + (C - P) * exp(r*T)
        # Prevents discounted futures vs cash spot mismatch from forcing deep ITM calls to 50% solver clamp
        forward_spot = spot
        if strikes_sorted:
            k_atm = strikes_sorted[atm_idx]
            c_atm = by_k[k_atm].get("CE", {}).get("close", 0.0)
            p_atm = by_k[k_atm].get("PE", {}).get("close", 0.0)
            if c_atm > 0 and p_atm > 0:
                import math
                forward_spot = k_atm + (c_atm - p_atm) * math.exp(0.065 * t_years)

        strikes_out = []
        tot_c_oi = tot_p_oi = tot_c_vol = tot_p_vol = 0
        for k in window:
            ce = by_k[k].get("CE", {"close": 0.0, "oi": 0, "oi_change": 0, "volume": 0})
            pe = by_k[k].get("PE", {"close": 0.0, "oi": 0, "oi_change": 0, "volume": 0})
            c_iv = implied_volatility(
                market_price=ce["close"],
                spot=max(forward_spot, 1.0),
                strike=k,
                time_years=t_years,
                rate=0.065,
                option_type="CE",
            ) if ce["close"] > 0 else None
            p_iv = implied_volatility(
                market_price=pe["close"],
                spot=max(forward_spot, 1.0),
                strike=k,
                time_years=t_years,
                rate=0.065,
                option_type="PE",
            ) if pe["close"] > 0 else None
            # Reject solver boundary artefacts (>= 0.499 when extrinsic <= 0) as None
            if c_iv is not None and c_iv >= 0.499:
                c_iv = None
            if p_iv is not None and p_iv >= 0.499:
                p_iv = None
            c_bs = black_scholes(spot=max(forward_spot, 1.0), strike=k, time_years=t_years, rate=0.065, vol=c_iv or 0.135, option_type="CE")
            p_bs = black_scholes(spot=max(forward_spot, 1.0), strike=k, time_years=t_years, rate=0.065, vol=p_iv or 0.135, option_type="PE")
            tot_c_oi += ce["oi"]
            tot_p_oi += pe["oi"]
            tot_c_vol += ce["volume"]
            tot_p_vol += pe["volume"]
            strikes_out.append({
                "strike": k,
                "callOi": ce["oi"],
                "callOiChange": ce["oi_change"],
                "callVolume": ce["volume"],
                "callIv": round(c_iv * 100.0, 2) if c_iv is not None else 0.0,
                "callLtp": ce["close"],
                "callGreeks": {g: c_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
                "putOi": pe["oi"],
                "putOiChange": pe["oi_change"],
                "putVolume": pe["volume"],
                "putIv": round(p_iv * 100.0, 2) if p_iv is not None else 0.0,
                "putLtp": pe["close"],
                "putGreeks": {g: p_bs[g] for g in ("delta", "gamma", "theta", "vega", "rho")},
            })

        return {
            "underlying": sym,
            "spotPrice": round(spot, 2),
            "forwardPrice": round(forward_spot, 2),
            "expiry": target_exp,
            "availableExpiries": expiries,
            "daysToExpiry": dte_days,
            "riskFreeRate": 0.065,
            "dataType": "EOD",
            "freshness": compute_freshness(self._is_stale()),
            "source": source,
            "timestampIst": f"{trad_dt}T15:30:00+05:30",
            "methodologyNote": "Real NSE UDiFF F&O Bhavcopy EOD prices, OI & volume; Greeks estimated via Black-Scholes (r=6.5%).",
            "pcrOi": round(tot_p_oi / max(tot_c_oi, 1), 3),
            "pcrVolume": round(tot_p_vol / max(tot_c_vol, 1), 3),
            "maxPain": compute_max_pain(strikes_out),
            "ivPercentile": None,
            "ivPercentileNote": "Historical multi-month IV surface required for IV percentile.",
            "strikes": strikes_out,
        }

    async def subscribe_quotes(self, instrument_ids: list[str]) -> AsyncIterator[MarketDataPoint[QuotePayload]]:
        self._subscriptions.update(instrument_ids)
        for q in await self.get_quotes(instrument_ids):
            yield q

    async def unsubscribe_quotes(self, instrument_ids: list[str]) -> None:
        self._subscriptions.difference_update(instrument_ids)

    async def health_check(self) -> ProviderHealth:
        exists = any(bhavcopy_pipeline.bhavcopy_dir.glob("BhavCopy_NSE_CM_*.csv"))
        return ProviderHealth(
            name=self.name,
            status="DEGRADED" if self._is_stale() else ("OK" if exists else "UNAVAILABLE"),
            dataType="EOD",
            freshness=compute_freshness(self._is_stale(), known=exists),
            entitlement=self.entitlement,
            detail="Official NSE & BSE UDiFF Bhavcopy Archive (data/raw/bhavcopy)",
        )
