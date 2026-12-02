from __future__ import annotations

from typing import List, Literal, Optional, Tuple

from app.models import Candle


def compute_ema_series(values: List[float], period: int) -> List[Optional[float]]:
    """Compute Exponential Moving Average series seeded with SMA(period)."""
    n = len(values)
    if period <= 0 or n < period:
        return [None] * n

    result: List[Optional[float]] = [None] * n
    sma = sum(values[:period]) / period
    result[period - 1] = sma
    k = 2.0 / (period + 1)

    prev = sma
    for i in range(period, n):
        curr = (values[i] - prev) * k + prev
        result[i] = curr
        prev = curr
    return result


def compute_rsi_series(closes: List[float], period: int = 14) -> List[Optional[float]]:
    """Compute Wilder's Relative Strength Index (RSI)."""
    n = len(closes)
    if n <= period:
        return [None] * n

    result: List[Optional[float]] = [None] * n
    gains: List[float] = []
    losses: List[float] = []

    for i in range(1, period + 1):
        delta = closes[i] - closes[i - 1]
        gains.append(max(delta, 0.0))
        losses.append(max(-delta, 0.0))

    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period

    if avg_loss == 0:
        result[period] = 100.0
    else:
        rs = avg_gain / avg_loss
        result[period] = 100.0 - (100.0 / (1.0 + rs))

    for i in range(period + 1, n):
        delta = closes[i] - closes[i - 1]
        gain = max(delta, 0.0)
        loss = max(-delta, 0.0)
        avg_gain = ((avg_gain * (period - 1)) + gain) / period
        avg_loss = ((avg_loss * (period - 1)) + loss) / period

        if avg_loss == 0:
            result[i] = 100.0
        else:
            rs = avg_gain / avg_loss
            result[i] = 100.0 - (100.0 / (1.0 + rs))

    return result


def compute_macd(
    closes: List[float],
    fast: int = 12,
    slow: int = 26,
    signal_period: int = 9,
) -> Tuple[float, float, float]:
    """Return latest (macd_line, signal_line, histogram)."""
    ema_fast = compute_ema_series(closes, fast)
    ema_slow = compute_ema_series(closes, slow)

    macd_values: List[float] = []
    for f_val, s_val in zip(ema_fast, ema_slow):
        if f_val is not None and s_val is not None:
            macd_values.append(f_val - s_val)

    if len(macd_values) < signal_period:
        latest_macd = macd_values[-1] if macd_values else 0.0
        return latest_macd, latest_macd, 0.0

    signal_series = compute_ema_series(macd_values, signal_period)
    latest_macd = macd_values[-1]
    latest_signal = signal_series[-1] if signal_series[-1] is not None else latest_macd
    return latest_macd, latest_signal, latest_macd - latest_signal


def compute_atr(candles: List[Candle], period: int = 14) -> float:
    """Compute Wilder's Average True Range (ATR)."""
    if len(candles) < 2:
        return 0.0

    true_ranges: List[float] = []
    for i in range(1, len(candles)):
        curr = candles[i]
        prev_close = candles[i - 1].close
        tr = max(
            curr.high - curr.low,
            abs(curr.high - prev_close),
            abs(curr.low - prev_close),
        )
        true_ranges.append(tr)

    if len(true_ranges) < period:
        return sum(true_ranges) / len(true_ranges)

    atr = sum(true_ranges[:period]) / period
    for tr in true_ranges[period:]:
        atr = ((atr * (period - 1)) + tr) / period
    return atr


def classify_htf_trend(htf_candles: List[Candle]) -> Literal["BULLISH", "BEARISH", "NEUTRAL"]:
    """Determine higher-timeframe directional bias from EMA20/EMA50 and close slope."""
    closes = [c.close for c in htf_candles]
    if len(closes) < 25:
        return "NEUTRAL"

    ema20 = compute_ema_series(closes, 20)
    ema50 = compute_ema_series(closes, 50)

    curr_close = closes[-1]
    e20 = ema20[-1]
    e20_prev = ema20[-4] if len(ema20) >= 4 else None
    e50 = ema50[-1] if len(ema50) > 0 else None

    if e20 is None:
        return "NEUTRAL"

    if e50 is not None:
        flat_tol = max(abs(curr_close) * 0.0003, 1e-6)
        if abs(e20 - e50) < flat_tol and abs(curr_close - e50) < flat_tol * 2:
            return "NEUTRAL"
        if curr_close > e20 > e50:
            return "BULLISH"
        if curr_close < e20 < e50:
            return "BEARISH"
        if curr_close > e50 and e20_prev is not None and e20 > e20_prev + flat_tol * 0.2:
            return "BULLISH"
        if curr_close < e50 and e20_prev is not None and e20 < e20_prev - flat_tol * 0.2:
            return "BEARISH"
        return "NEUTRAL"

    # Fallback when fewer than 50 HTF candles
    if e20_prev is not None:
        if curr_close > e20 and e20 > e20_prev:
            return "BULLISH"
        if curr_close < e20 and e20 < e20_prev:
            return "BEARISH"
    return "NEUTRAL"
