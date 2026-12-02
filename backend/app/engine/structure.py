from __future__ import annotations

from typing import List, Literal, Tuple

from app.models import Candle, StructureSnapshot


def _cluster_levels(levels: List[float], tolerance: float) -> List[float]:
    if not levels:
        return []
    sorted_levels = sorted(levels)
    clusters: List[List[float]] = [[sorted_levels[0]]]
    for lvl in sorted_levels[1:]:
        if abs(lvl - clusters[-1][-1]) <= tolerance:
            clusters[-1].append(lvl)
        else:
            clusters.append([lvl])
    return [sum(group) / len(group) for group in clusters]


def detect_swings(
    candles: List[Candle],
    window: int = 3,
) -> Tuple[List[Tuple[int, float]], List[Tuple[int, float]]]:
    """Detect fractal Swing Highs and Swing Lows."""
    swing_highs: List[Tuple[int, float]] = []
    swing_lows: List[Tuple[int, float]] = []

    n = len(candles)
    if n < window * 2 + 1:
        return swing_highs, swing_lows

    for i in range(window, n - window):
        curr_high = candles[i].high
        curr_low = candles[i].low

        is_high = all(
            curr_high >= candles[j].high for j in range(i - window, i + window + 1) if j != i
        )
        is_low = all(
            curr_low <= candles[j].low for j in range(i - window, i + window + 1) if j != i
        )

        if is_high:
            swing_highs.append((i, curr_high))
        if is_low:
            swing_lows.append((i, curr_low))

    return swing_highs, swing_lows


def detect_candle_pattern(candles: List[Candle]) -> str:
    """Detect high-signal candlestick confirmation on the latest completed/current bars."""
    if len(candles) < 3:
        return "Tidak ada pola reversal spesifik"

    curr = candles[-1]
    prev = candles[-2]

    curr_body = abs(curr.close - curr.open)
    curr_range = max(curr.high - curr.low, 1e-9)
    upper_wick = curr.high - max(curr.open, curr.close)
    lower_wick = min(curr.open, curr.close) - curr.low

    prev_body = abs(prev.close - prev.open)

    # Bullish Engulfing
    if (
        prev.close < prev.open
        and curr.close > curr.open
        and curr.open <= prev.close
        and curr.close >= prev.open
        and curr_body > prev_body * 0.9
    ):
        return "Bullish Engulfing (tekanan beli mendominasi)"

    # Bearish Engulfing
    if (
        prev.close > prev.open
        and curr.close < curr.open
        and curr.open >= prev.close
        and curr.close <= prev.open
        and curr_body > prev_body * 0.9
    ):
        return "Bearish Engulfing (tekanan jual mendominasi)"

    # Bullish Pin Bar / Hammer
    if lower_wick >= curr_range * 0.55 and upper_wick <= curr_range * 0.25:
        return "Bullish Pin Bar (penolakan harga di area bawah)"

    # Bearish Pin Bar / Shooting Star
    if upper_wick >= curr_range * 0.55 and lower_wick <= curr_range * 0.25:
        return "Bearish Pin Bar (penolakan harga di area atas)"

    # Strong momentum bar
    if curr_body >= curr_range * 0.72:
        if curr.close > curr.open:
            return "Candle Bullish Impulsif (body kuat)"
        return "Candle Bearish Impulsif (body kuat)"

    # Inside bar
    if curr.high <= prev.high and curr.low >= prev.low:
        return "Inside Bar (konsolidasi menjelang breakout)"

    return "Pergerakan candle netral"


def analyze_structure(candles: List[Candle], atr: float, decimals: int) -> StructureSnapshot:
    recent = candles[-120:] if len(candles) > 120 else candles
    current_price = recent[-1].close
    tolerance = max(atr * 0.45, current_price * 0.0005)

    swing_highs, swing_lows = detect_swings(recent, window=3)

    # Determine market structure from latest two swing highs & swing lows
    market_structure: Literal["UPTREND", "DOWNTREND", "RANGING"] = "RANGING"
    if len(swing_highs) >= 2 and len(swing_lows) >= 2:
        hh = swing_highs[-1][1] > swing_highs[-2][1]
        hl = swing_lows[-1][1] > swing_lows[-2][1]
        lh = swing_highs[-1][1] < swing_highs[-2][1]
        ll = swing_lows[-1][1] < swing_lows[-2][1]

        if hh and hl:
            market_structure = "UPTREND"
        elif lh and ll:
            market_structure = "DOWNTREND"

    raw_levels = [lvl for _, lvl in swing_highs] + [lvl for _, lvl in swing_lows]
    clustered = _cluster_levels(raw_levels, tolerance=tolerance)

    min_sep = max(atr * 0.45, current_price * 0.0004)
    supports = sorted(
        [round(lvl, decimals) for lvl in clustered if lvl < current_price - min_sep],
        reverse=True,
    )[:3]
    resistances = sorted(
        [round(lvl, decimals) for lvl in clustered if lvl > current_price + min_sep]
    )[:3]

    # Fallbacks using recent rolling low/high if no clustered swing exists on one side
    if not supports:
        recent_low = min(c.low for c in recent[-30:])
        if recent_low < current_price:
            supports = [round(recent_low, decimals)]
    if not resistances:
        recent_high = max(c.high for c in recent[-30:])
        if recent_high > current_price:
            resistances = [round(recent_high, decimals)]

    return StructureSnapshot(
        nearest_support=supports[0] if supports else None,
        nearest_resistance=resistances[0] if resistances else None,
        support_levels=supports,
        resistance_levels=resistances,
        candle_pattern=detect_candle_pattern(recent),
        market_structure=market_structure,
    )
