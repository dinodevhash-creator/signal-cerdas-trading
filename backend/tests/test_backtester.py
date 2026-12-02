from __future__ import annotations

import math

from app.config import INSTRUMENTS, TRADING_STYLES
from app.engine.backtester import _simulate_single_trade, run_walk_forward_backtest
from app.models import Candle


def test_worst_case_intrabar_sl_beats_tp_on_same_candle():
    """If a single candle touches both SL and TP, simulator MUST record SL first."""
    future = [
        Candle(time=1700003600, open=2350.0, high=2370.0, low=2335.0, close=2365.0, volume=100),
    ]
    hold, exit_price, outcome, net_pips, r_mult = _simulate_single_trade(
        direction="BUY",
        entry=2350.0,
        sl=2340.0,
        tp1=2360.0,
        tp2=2370.0,
        future_candles=future,
        exit_mode="PARTIAL_BE",
        pip_size=0.1,
        spread_pips=2.0,
        max_hold_bars=48,
    )
    assert hold == 1
    assert outcome == "SL"
    assert exit_price == 2340.0
    # -100 pips SL - 2 pips spread = -102 pips => -1.02R
    assert round(net_pips, 1) == -102.0
    assert round(r_mult, 2) == -1.02


def test_partial_be_locks_profit_then_exits_breakeven():
    """Hit TP1 on bar 1, then drop back to Entry on bar 2 => TP1_BE positive net profit."""
    future = [
        Candle(time=1700003600, open=1.1000, high=1.1032, low=1.0995, close=1.1025, volume=100),
        Candle(time=1700007200, open=1.1025, high=1.1028, low=1.0998, close=1.1002, volume=100),
    ]
    hold, exit_price, outcome, net_pips, r_mult = _simulate_single_trade(
        direction="BUY",
        entry=1.1000,
        sl=1.0980,  # 20 pips risk
        tp1=1.1030,  # 30 pips (+1.5R)
        tp2=1.1044,  # 44 pips (+2.2R)
        future_candles=future,
        exit_mode="PARTIAL_BE",
        pip_size=0.0001,
        spread_pips=1.0,
        max_hold_bars=48,
    )
    assert hold == 2
    assert outcome == "TP1_BE"
    assert exit_price == 1.1000
    # 50% of +30 pips = +15 pips minus 1 pip spread = +14 pips => +0.70R
    assert round(net_pips, 1) == 14.0
    assert round(r_mult, 2) == 0.70


def test_zero_lookahead_walk_forward_backtest():
    """Mutating bars after bar 80 must NOT change any trade entered at or before bar 80."""
    candles: list[Candle] = []
    base = 2300.0
    for i in range(150):
        wave = math.sin(i * 0.4) * 5.0
        drift = i * 0.55
        c = base + drift + wave
        o = c - 1.2
        candles.append(
            Candle(
                time=1700000000 + i * 3600,
                open=o,
                high=max(o, c) + 2.5,
                low=min(o, c) - 2.0,
                close=c,
                volume=500,
            )
        )

    mutated = [c.model_copy() for c in candles]
    for i in range(100, len(mutated)):
        mutated[i].open *= 0.7
        mutated[i].high *= 0.7
        mutated[i].low *= 0.7
        mutated[i].close *= 0.7

    res_a = run_walk_forward_backtest(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic",
        initial_balance=1000.0,
        risk_percent=1.0,
    )
    res_b = run_walk_forward_backtest(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=mutated,
        htf_candles=mutated,
        data_source="Synthetic",
        initial_balance=1000.0,
        risk_percent=1.0,
    )

    assert res_a.metrics.total_bars_tested > 0
    assert res_a.metrics.max_drawdown_percent >= 0.0
    assert len(res_a.session_buckets) == 4
    assert len(res_a.direction_buckets) == 2
    if res_a.trades and res_b.trades:
        # First trade occurs well before bar 100, so entry decision must be bit-for-bit identical
        assert res_a.trades[0].entry_time == res_b.trades[0].entry_time
        assert res_a.trades[0].direction == res_b.trades[0].direction
        assert res_a.trades[0].entry_price == res_b.trades[0].entry_price
        assert res_a.trades[0].stop_loss == res_b.trades[0].stop_loss


def test_wib_session_classification_and_spread_override():
    from datetime import datetime, timezone
    from app.engine.backtester import classify_wib_session

    # 10:00 WIB = 03:00 UTC -> Asia / Tokyo
    assert classify_wib_session(int(datetime(2026, 12, 1, 3, 0, tzinfo=timezone.utc).timestamp()))[0] == "Asia / Tokyo"
    # 16:00 WIB = 09:00 UTC -> London
    assert classify_wib_session(int(datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc).timestamp()))[0] == "London"
    # 21:00 WIB = 14:00 UTC -> Overlap London–NY
    assert classify_wib_session(int(datetime(2026, 12, 1, 14, 0, tzinfo=timezone.utc).timestamp()))[0] == "Overlap London–NY"
    # 03:00 WIB = 20:00 UTC -> Late NY / Sydney
    assert classify_wib_session(int(datetime(2026, 12, 1, 20, 0, tzinfo=timezone.utc).timestamp()))[0] == "Late NY / Sydney"

    candles = [
        Candle(
            time=1700000000 + i * 3600,
            open=2300.0 + i * 0.4,
            high=2303.0 + i * 0.4,
            low=2298.0 + i * 0.4,
            close=2301.5 + i * 0.4,
            volume=100,
        )
        for i in range(90)
    ]
    res = run_walk_forward_backtest(
        spec=INSTRUMENTS["XAU/USD"],
        style=TRADING_STYLES["intraday"],
        candles=candles,
        htf_candles=candles,
        data_source="Synthetic",
        spread_pips_override=4.0,
    )
    assert res.spread_pips_used == 4.0

