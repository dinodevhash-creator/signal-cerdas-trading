from __future__ import annotations

import math

from app.config import CANONICAL_STYLE_IDS, INSTRUMENTS, resolve_style
from app.engine.signal_engine import generate_signal
from app.models import Candle
from app.services.market_data import resample_candles


def test_resample_1h_to_h4_ohlcv_alignment():
    """Verify 4 hourly candles aggregate into exact aligned 4h UTC OHLCV candle."""
    # Start at 2026-12-01 00:00:00 UTC (divisible by 14400)
    base_ts = 1796083200
    assert base_ts % 14400 == 0
    hourly = [
        Candle(time=base_ts + 0 * 3600, open=2600.0, high=2610.0, low=2595.0, close=2605.0, volume=100),
        Candle(time=base_ts + 1 * 3600, open=2605.0, high=2620.0, low=2602.0, close=2615.0, volume=150),
        Candle(time=base_ts + 2 * 3600, open=2615.0, high=2618.0, low=2590.0, close=2598.0, volume=120),
        Candle(time=base_ts + 3 * 3600, open=2598.0, high=2612.0, low=2596.0, close=2609.0, volume=130),
        # Next 4h bucket
        Candle(time=base_ts + 4 * 3600, open=2609.0, high=2625.0, low=2608.0, close=2622.0, volume=200),
    ]
    h4 = resample_candles(hourly, bucket_seconds=14400)
    assert len(h4) == 2
    assert h4[0].time == base_ts
    assert h4[0].open == 2600.0
    assert h4[0].high == 2620.0
    assert h4[0].low == 2590.0
    assert h4[0].close == 2609.0
    assert h4[0].volume == 500.0
    assert h4[1].time == base_ts + 14400
    assert h4[1].close == 2622.0


def test_resolve_all_8_timeframes_and_legacy_aliases():
    assert CANONICAL_STYLE_IDS == ["m1", "m5", "m15", "m30", "h1", "h4", "d1", "w1"]
    for sid in CANONICAL_STYLE_IDS:
        cfg = resolve_style(sid)
        assert cfg is not None and cfg.id == sid

    assert resolve_style("scalping").id == "m15"  # type: ignore[union-attr]
    assert resolve_style("intraday").id == "h1"  # type: ignore[union-attr]
    assert resolve_style("swing").id == "d1"  # type: ignore[union-attr]
    assert resolve_style("w").id == "w1"  # type: ignore[union-attr]


def test_signal_engine_runs_cleanly_on_new_timeframes():
    candles = []
    for i in range(100):
        c = 2600.0 + i * 0.6 + math.sin(i * 0.5) * 3.0
        o = c - 0.8
        candles.append(
            Candle(
                time=1796083200 + i * 300,
                open=o,
                high=max(o, c) + 1.5,
                low=min(o, c) - 1.5,
                close=c,
                volume=100,
            )
        )

    for sid in ("m1", "m5", "m30", "h4", "w1"):
        cfg = resolve_style(sid)
        assert cfg is not None
        res = generate_signal(
            spec=INSTRUMENTS["XAU/USD"],
            style=cfg,
            candles=candles,
            htf_candles=candles,
            data_source="Synthetic",
        )
        assert res.timeframe == cfg.timeframe_label
        assert res.style == sid
        assert res.direction in ("BUY", "SELL", "WAIT")
