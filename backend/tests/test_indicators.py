from __future__ import annotations

from app.engine.indicators import (
    classify_htf_trend,
    compute_atr,
    compute_ema_series,
    compute_macd,
    compute_rsi_series,
)
from app.models import Candle


def _make_trend_candles(start: float, step: float, count: int = 80) -> list[Candle]:
    candles: list[Candle] = []
    price = start
    for i in range(count):
        o = price
        c = price + step
        h = max(o, c) + abs(step) * 0.6
        l = min(o, c) - abs(step) * 0.4
        candles.append(Candle(time=1700000000 + i * 3600, open=o, high=h, low=l, close=c, volume=100))
        price = c
    return candles


def test_ema_series_monotonic_uptrend():
    closes = [100.0 + i for i in range(60)]
    ema20 = compute_ema_series(closes, 20)
    ema50 = compute_ema_series(closes, 50)
    assert ema20[18] is None
    assert ema20[19] is not None
    assert ema20[-1] is not None and ema50[-1] is not None
    assert closes[-1] > ema20[-1] > ema50[-1]


def test_rsi_uptrend_and_downtrend():
    up_closes = [100.0 + i * 0.8 for i in range(40)]
    down_closes = [200.0 - i * 0.8 for i in range(40)]
    rsi_up = compute_rsi_series(up_closes, 14)[-1]
    rsi_down = compute_rsi_series(down_closes, 14)[-1]
    assert rsi_up is not None and rsi_up > 80.0
    assert rsi_down is not None and rsi_down < 20.0


def test_macd_and_atr_positive_in_uptrend():
    candles = _make_trend_candles(2300.0, 1.5, count=70)
    closes = [c.close for c in candles]
    macd_val, sig_val, _ = compute_macd(closes)
    atr = compute_atr(candles, 14)
    assert macd_val > 0
    assert sig_val > 0
    assert atr > 0


def test_htf_trend_classification():
    bull = _make_trend_candles(1.0500, 0.0012, count=70)
    bear = _make_trend_candles(1.2000, -0.0012, count=70)
    assert classify_htf_trend(bull) == "BULLISH"
    assert classify_htf_trend(bear) == "BEARISH"
