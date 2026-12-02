from __future__ import annotations

import math

from app.config import INSTRUMENTS, TRADING_STYLES
from app.engine.signal_engine import generate_signal
from app.models import Candle


def _build_pullback_uptrend(count: int = 120) -> list[Candle]:
    """Steady uptrend with natural oscillations so RSI stays in healthy bullish zone (55-65)."""
    candles: list[Candle] = []
    base = 2300.0
    for i in range(count):
        wave = math.sin(i * 0.55) * 6.0
        drift = i * 0.45
        c = base + drift + wave
        o = c - (1.4 if i % 3 != 0 else -1.1)
        h = max(o, c) + 2.2
        l = min(o, c) - 2.0
        candles.append(Candle(time=1700000000 + i * 3600, open=o, high=h, low=l, close=c, volume=500))
    # Final bar bullish bounce without overbought extreme
    prev = candles[-1]
    candles.append(
        Candle(
            time=prev.time + 3600,
            open=prev.close - 1.5,
            high=prev.close + 3.2,
            low=prev.close - 4.0,
            close=prev.close + 2.5,
            volume=800,
        )
    )
    return candles


def _build_pullback_downtrend(count: int = 120) -> list[Candle]:
    candles: list[Candle] = []
    base = 2600.0
    for i in range(count):
        wave = math.sin(i * 0.55) * 6.0
        drift = -i * 0.45
        c = base + drift + wave
        o = c + (1.4 if i % 3 != 0 else -1.1)
        h = max(o, c) + 2.0
        l = min(o, c) - 2.2
        candles.append(Candle(time=1700000000 + i * 3600, open=o, high=h, low=l, close=c, volume=500))
    prev = candles[-1]
    candles.append(
        Candle(
            time=prev.time + 3600,
            open=prev.close + 1.5,
            high=prev.close + 4.0,
            low=prev.close - 3.2,
            close=prev.close - 2.5,
            volume=800,
        )
    )
    return candles


def _build_choppy_sideways(count: int = 120) -> list[Candle]:
    candles: list[Candle] = []
    for i in range(count):
        delta = 0.0005 if i % 2 == 0 else -0.0005
        o = 1.1000
        c = 1.1000 + delta
        candles.append(
            Candle(
                time=1700000000 + i * 3600,
                open=o,
                high=1.1012,
                low=1.0988,
                close=c,
                volume=100,
            )
        )
    return candles


def test_buy_signal_level_invariants():
    candles = _build_pullback_uptrend()
    res = generate_signal(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic Test",
    )
    assert res.direction in ("BUY", "WAIT")
    if res.direction == "BUY":
        assert res.stop_loss is not None and res.entry is not None
        assert res.take_profit_1 is not None and res.take_profit_2 is not None
        assert res.stop_loss < res.entry < res.take_profit_1 < res.take_profit_2
        assert res.risk_reward_1 is not None and res.risk_reward_1 >= 1.15
        assert res.confidence >= 55


def test_sell_signal_level_invariants():
    candles = _build_pullback_downtrend()
    res = generate_signal(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic Test",
    )
    assert res.direction in ("SELL", "WAIT")
    if res.direction == "SELL":
        assert res.stop_loss is not None and res.entry is not None
        assert res.take_profit_1 is not None and res.take_profit_2 is not None
        assert res.take_profit_2 < res.take_profit_1 < res.entry < res.stop_loss
        assert res.risk_reward_1 is not None and res.risk_reward_1 >= 1.15


def test_choppy_market_returns_wait():
    candles = _build_choppy_sideways()
    res = generate_signal(
        spec=INSTRUMENTS["EUR/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic Test",
    )
    assert res.direction == "WAIT"
    assert res.entry is None
    assert res.stop_loss is None
