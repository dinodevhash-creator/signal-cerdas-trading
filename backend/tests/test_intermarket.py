from __future__ import annotations

import math

from app.config import INSTRUMENTS, TRADING_STYLES
from app.engine.intermarket import evaluate_intermarket
from app.engine.signal_engine import generate_signal
from app.models import Candle


def _trend_bars(start: float, step: float, count: int = 40) -> list[Candle]:
    bars: list[Candle] = []
    p = start
    for i in range(count):
        o = p
        c = p + step
        bars.append(
            Candle(
                time=1700000000 + i * 3600,
                open=o,
                high=max(o, c) + abs(step) * 0.4,
                low=min(o, c) - abs(step) * 0.4,
                close=c,
                volume=100,
            )
        )
        p = c
    return bars


def test_gold_intermarket_supporting_vs_conflicting():
    # DXY down + US10Y down + Silver up => strongly supports BUY XAU/USD
    supporting_feeds = {
        "DXY": _trend_bars(106.0, -0.08),
        "US10Y": _trend_bars(4.5, -0.01),
        "XAG/USD": _trend_bars(30.0, +0.08),
    }
    items, adj, conflict, _ = evaluate_intermarket("XAU/USD", supporting_feeds, "BUY")
    assert len(items) == 3
    assert adj > 0
    assert conflict is False
    assert all(it.alignment == "SUPPORTING" for it in items)

    # DXY surging + US10Y surging + Silver falling => strong conflict against BUY XAU/USD
    conflicting_feeds = {
        "DXY": _trend_bars(104.0, +0.10),
        "US10Y": _trend_bars(4.1, +0.02),
        "XAG/USD": _trend_bars(32.0, -0.09),
    }
    items2, adj2, conflict2, _ = evaluate_intermarket("XAU/USD", conflicting_feeds, "BUY")
    assert len(items2) == 3
    assert adj2 < 0
    assert conflict2 is True


def test_signal_engine_holds_wait_on_strong_intermarket_conflict():
    # Healthy bullish XAU/USD chart
    candles: list[Candle] = []
    for i in range(120):
        wave = math.sin(i * 0.55) * 5.0
        c = 2300.0 + i * 0.45 + wave
        o = c - (1.2 if i % 3 != 0 else -1.0)
        candles.append(
            Candle(
                time=1700000000 + i * 3600,
                open=o,
                high=max(o, c) + 2.0,
                low=min(o, c) - 2.0,
                close=c,
                volume=500,
            )
        )

    # Opposing macro: DXY + US10Y surging while Silver drops
    opposing_macro = {
        "DXY": _trend_bars(103.0, +0.12, 60),
        "US10Y": _trend_bars(4.0, +0.02, 60),
        "XAG/USD": _trend_bars(33.0, -0.10, 60),
    }

    res = generate_signal(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic",
        intermarket_candles=opposing_macro,
        enable_quality_guards=True,
    )
    assert res.direction == "WAIT"
    assert len(res.intermarket) == 3
