from __future__ import annotations

import asyncio
import time
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Tuple

import httpx

from app.config import INSTRUMENTS
from app.models import Candle

WIB_TZ = timezone(timedelta(hours=7))

_CANDLE_CACHE: Dict[Tuple[str, str, str], Tuple[float, List[Candle], str]] = {}
_PRICE_CACHE: Dict[str, Tuple[float, float]] = {}
_YAHOO_LOCK = asyncio.Lock()
_LAST_YAHOO_CALL = 0.0

YAHOO_HOSTS = [
    "https://query2.finance.yahoo.com/v8/finance/chart/{symbol}",
    "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}",
]
KRAKEN_OHLC_URL = "https://api.kraken.com/0/public/OHLC"

YAHOO_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

KRAKEN_INTERVAL_MAP = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "1h": 60,
    "4h": 240,
    "1d": 1440,
    "1wk": 10080,
}


def resample_candles(candles: List[Candle], bucket_seconds: int) -> List[Candle]:
    """Deterministically aggregate lower-timeframe candles into aligned UTC timeframe buckets (e.g., 1h -> 4h)."""
    if not candles or bucket_seconds <= 0:
        return candles

    buckets: Dict[int, List[Candle]] = {}
    for bar in sorted(candles, key=lambda b: b.time):
        bucket_start = (bar.time // bucket_seconds) * bucket_seconds
        buckets.setdefault(bucket_start, []).append(bar)

    aggregated: List[Candle] = []
    for bucket_start in sorted(buckets.keys()):
        group = buckets[bucket_start]
        aggregated.append(
            Candle(
                time=bucket_start,
                open=group[0].open,
                high=max(b.high for b in group),
                low=min(b.low for b in group),
                close=group[-1].close,
                volume=sum(b.volume for b in group),
            )
        )
    return aggregated


class MarketDataError(RuntimeError):
    """Raised when live market data cannot be retrieved or parsed."""


def format_timestamps(ts: datetime | None = None) -> Tuple[str, str]:
    now_utc = ts or datetime.now(timezone.utc)
    now_wib = now_utc.astimezone(WIB_TZ)
    return (
        now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
        now_wib.strftime("%d %b %Y, %H:%M WIB"),
    )


def parse_yahoo_chart_payload(payload: dict) -> List[Candle]:
    chart = payload.get("chart") or {}
    if chart.get("error"):
        err_desc = chart["error"].get("description", "Yahoo Finance API error")
        raise MarketDataError(f"Gagal mengambil data pasar: {err_desc}")

    results = chart.get("result") or []
    if not results:
        raise MarketDataError("Data pasar tidak tersedia untuk simbol ini.")

    result = results[0]
    timestamps = result.get("timestamp") or []
    indicators = (result.get("indicators") or {}).get("quote") or []
    if not timestamps or not indicators:
        raise MarketDataError("Seri candle kosong dari penyedia data.")

    quote = indicators[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []

    candles: List[Candle] = []
    seen_times = set()

    for idx, ts in enumerate(timestamps):
        if ts is None or ts in seen_times:
            continue
        o = opens[idx] if idx < len(opens) else None
        h = highs[idx] if idx < len(highs) else None
        l = lows[idx] if idx < len(lows) else None
        c = closes[idx] if idx < len(closes) else None
        v = volumes[idx] if idx < len(volumes) else 0.0

        if None in (o, h, l, c):
            continue
        if h < l or o <= 0 or c <= 0:
            continue

        seen_times.add(ts)
        candles.append(
            Candle(
                time=int(ts),
                open=float(o),
                high=float(h),
                low=float(l),
                close=float(c),
                volume=float(v or 0.0),
            )
        )

    candles.sort(key=lambda bar: bar.time)
    if len(candles) < 30:
        raise MarketDataError(
            f"Jumlah candle terlalu sedikit ({len(candles)} bar) untuk analisa teknikal yang valid."
        )
    return candles


async def _fetch_kraken_crypto(pair: str, interval: str) -> Tuple[List[Candle], str]:
    kraken_interval = KRAKEN_INTERVAL_MAP.get(interval, 60)
    params = {"pair": pair, "interval": kraken_interval}
    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
        resp = await client.get(KRAKEN_OHLC_URL, params=params, headers=YAHOO_HEADERS)
        resp.raise_for_status()
        payload = resp.json()

    if payload.get("error"):
        raise MarketDataError(f"Kraken API error: {payload['error']}")

    result = payload.get("result") or {}
    ohlc_rows = None
    for key, val in result.items():
        if key != "last" and isinstance(val, list):
            ohlc_rows = val
            break

    if not ohlc_rows:
        raise MarketDataError(f"Data OHLC Kraken untuk {pair} kosong.")

    candles: List[Candle] = []
    seen = set()
    for row in ohlc_rows:
        ts = int(row[0])
        if ts in seen:
            continue
        seen.add(ts)
        candles.append(
            Candle(
                time=ts,
                open=float(row[1]),
                high=float(row[2]),
                low=float(row[3]),
                close=float(row[4]),
                volume=float(row[6]),
            )
        )
    candles.sort(key=lambda b: b.time)
    if len(candles) < 30:
        raise MarketDataError("Jumlah candle Kraken tidak mencukupi.")
    return candles, f"Kraken Public OHLC ({pair})"


async def _fetch_yahoo_with_retry(
    symbol: str,
    interval: str,
    range_str: str,
) -> Tuple[List[Candle], str]:
    global _LAST_YAHOO_CALL
    params = {
        "interval": interval,
        "range": range_str,
        "includePrePost": "false",
    }

    last_err: Exception | None = None
    async with _YAHOO_LOCK:
        for attempt in range(3):
            elapsed = time.monotonic() - _LAST_YAHOO_CALL
            if elapsed < 0.35:
                await asyncio.sleep(0.35 - elapsed)

            url_tpl = YAHOO_HOSTS[attempt % len(YAHOO_HOSTS)]
            url = url_tpl.format(symbol=symbol)
            try:
                async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
                    resp = await client.get(url, params=params, headers=YAHOO_HEADERS)
                _LAST_YAHOO_CALL = time.monotonic()

                if resp.status_code == 429:
                    last_err = MarketDataError("Rate limit sementara dari Yahoo Finance (HTTP 429).")
                    await asyncio.sleep(0.8 * (attempt + 1))
                    continue

                resp.raise_for_status()
                payload = resp.json()
                candles = parse_yahoo_chart_payload(payload)
                return candles, f"Yahoo Finance ({symbol})"
            except (httpx.HTTPError, ValueError, MarketDataError) as exc:
                _LAST_YAHOO_CALL = time.monotonic()
                last_err = exc
                await asyncio.sleep(0.4 * (attempt + 1))

    raise MarketDataError(f"Koneksi ke sumber data pasar gagal: {last_err}")


async def fetch_symbol_candles(
    symbol_key: str,
    yahoo_symbol: str,
    interval: str,
    range_str: str,
    ttl_seconds: int = 120,
    force_refresh: bool = False,
) -> Tuple[List[Candle], str]:
    """Fetch OHLCV candles for any market or macro reference symbol with caching."""
    cache_key = (yahoo_symbol, interval, range_str)
    now = time.monotonic()

    if not force_refresh and cache_key in _CANDLE_CACHE:
        expires_at, cached_candles, source_label = _CANDLE_CACHE[cache_key]
        if now < expires_at:
            return cached_candles, source_label

    if symbol_key == "BTC/USD":
        try:
            candles, source_label = await _fetch_kraken_crypto("XBTUSD", interval)
            _CANDLE_CACHE[cache_key] = (now + ttl_seconds, candles, source_label)
            _PRICE_CACHE[symbol_key] = (now + 30.0, candles[-1].close)
            return candles, source_label
        except Exception:
            pass
    elif symbol_key == "ETH/USD":
        try:
            candles, source_label = await _fetch_kraken_crypto("ETHUSD", interval)
            _CANDLE_CACHE[cache_key] = (now + ttl_seconds, candles, source_label)
            _PRICE_CACHE[symbol_key] = (now + 30.0, candles[-1].close)
            return candles, source_label
        except Exception:
            pass

    if interval == "4h":
        raw_1h, raw_source = await _fetch_yahoo_with_retry(
            symbol=yahoo_symbol,
            interval="1h",
            range_str=range_str,
        )
        candles = resample_candles(raw_1h, bucket_seconds=14400)
        if len(candles) < 30:
            raise MarketDataError(
                f"Jumlah candle H4 terlalu sedikit ({len(candles)} bar) setelah agregasi."
            )
        source_label = f"{raw_source} · H4"
    else:
        candles, source_label = await _fetch_yahoo_with_retry(
            symbol=yahoo_symbol,
            interval=interval,
            range_str=range_str,
        )
    _CANDLE_CACHE[cache_key] = (now + ttl_seconds, candles, source_label)
    if symbol_key in INSTRUMENTS:
        _PRICE_CACHE[symbol_key] = (now + 30.0, candles[-1].close)
    return candles, source_label


async def fetch_candles(
    instrument_id: str,
    interval: str,
    range_str: str,
    ttl_seconds: int = 60,
    force_refresh: bool = False,
) -> Tuple[List[Candle], str]:
    spec = INSTRUMENTS.get(instrument_id)
    if not spec:
        raise MarketDataError(f"Instrumen tidak dikenal: {instrument_id}")

    return await fetch_symbol_candles(
        symbol_key=spec.id,
        yahoo_symbol=spec.yahoo_symbol,
        interval=interval,
        range_str=range_str,
        ttl_seconds=ttl_seconds,
        force_refresh=force_refresh,
    )


async def fetch_intermarket_candles(
    symbols: List[str],
    interval: str,
    range_str: str,
    ttl_seconds: int = 180,
    force_refresh: bool = False,
) -> Dict[str, List[Candle]]:
    """Best-effort sequential fetch of correlated macro/intermarket candles."""
    from app.config import INTERMARKET_FEEDS

    out: Dict[str, List[Candle]] = {}
    for sym in symbols:
        feed = INTERMARKET_FEEDS.get(sym)
        if not feed:
            continue
        try:
            candles, _ = await fetch_symbol_candles(
                symbol_key=sym,
                yahoo_symbol=feed["yahoo_symbol"],
                interval=interval,
                range_str=range_str,
                ttl_seconds=ttl_seconds,
                force_refresh=force_refresh,
            )
            out[sym] = candles
        except Exception:
            # Never fail primary signal if one secondary macro feed hiccups
            continue
    return out


async def fetch_latest_price(instrument_id: str, force_refresh: bool = False) -> Tuple[float, str]:
    spec = INSTRUMENTS.get(instrument_id)
    if not spec:
        raise MarketDataError(f"Instrumen tidak dikenal: {instrument_id}")

    now = time.monotonic()
    if not force_refresh and instrument_id in _PRICE_CACHE:
        expires_at, price = _PRICE_CACHE[instrument_id]
        if now < expires_at:
            return price, f"Yahoo Finance ({spec.yahoo_symbol})"

    candles, source_label = await fetch_candles(
        instrument_id=instrument_id,
        interval="15m",
        range_str="2d",
        ttl_seconds=30,
        force_refresh=force_refresh,
    )
    return candles[-1].close, source_label
