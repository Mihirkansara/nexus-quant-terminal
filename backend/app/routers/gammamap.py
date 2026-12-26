"""
gammamap.py — Gamma levels for the Flow Map desk. BTC / ETH from Deribit open interest;
gold from GLD ETF options (Yahoo, unofficial and delayed), returned in GLD dollars together
with the time of the GLD price so the client can rescale to the gold price at that moment.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import yfinance as yf
from fastapi import APIRouter, HTTPException

from ..core.gamma_map import gamma_map
from ..core.positioning import parse_book
from .positioning import _book, _clean
from .vol import _cached

router = APIRouter(prefix="/gammamap", tags=["gammamap"])

MAX_DAYS = 60
_NY = ZoneInfo("America/New_York")


def _chain_rows(expiry, spot, now):
    close = datetime.strptime(expiry, "%Y-%m-%d").replace(hour=16, tzinfo=_NY)
    T = (close - now).total_seconds() / (365 * 86400)
    if T <= 0:
        return []
    chain = yf.Ticker("GLD").option_chain(expiry)
    rows = []
    for frame, is_call in ((chain.calls, True), (chain.puts, False)):
        for k, iv, oi in zip(frame["strike"], frame["impliedVolatility"], frame["openInterest"]):
            # Yahoo prints placeholder vols (~0) on strikes without a two-sided quote.
            if oi == oi and oi > 0 and 0.04 < iv < 2.5 and abs(k / spot - 1) < 0.35:
                rows.append((expiry, max(T, 1 / 8760), float(k), is_call, float(iv), float(oi) * 100, float(spot)))
    return rows


def _gld():
    tk = yf.Ticker("GLD")
    bars = tk.history(period="5d", interval="5m")
    if bars.empty:
        raise ValueError("no GLD price")
    spot = float(bars["Close"].iloc[-1])
    asof = int(bars.index[-1].timestamp() * 1000)
    now = datetime.now(timezone.utc)
    last = (now + timedelta(days=MAX_DAYS)).strftime("%Y-%m-%d")
    expiries = [e for e in tk.options if e <= last][:14]
    with ThreadPoolExecutor(4) as pool:
        rows = [r for part in pool.map(lambda e: _chain_rows(e, spot, now), expiries) for r in part]
    if len(rows) < 40:
        raise ValueError("too few GLD options with usable quotes")
    return rows, spot, asof


@router.get("/{market}")
def gamma_levels(market: str, convention: str = "classic"):
    market = market.upper()
    if market not in ("BTC", "ETH", "XAU"):
        raise HTTPException(404, "Gamma levels are available for BTC, ETH and XAU.")
    if convention not in ("classic", "short_all"):
        raise HTTPException(422, "convention must be 'classic' or 'short_all'.")
    try:
        if market == "XAU":
            rows, spot, asof = _cached("gammamap:gld", 300, _gld)
            meta = {"unit": "GLD", "source": "GLD options via Yahoo Finance (unofficial, delayed)"}
        else:
            book, spot, asof = _book(market)
            rows = parse_book(book, int(time.time() * 1000), MAX_DAYS)
            meta = {"unit": market, "source": "Deribit open interest"}
        rep = gamma_map(rows, spot, convention)
    except Exception as e:
        raise HTTPException(503, f"Options data unavailable: {e}")
    return _clean({"market": market, "asof": asof, **meta, **rep})
