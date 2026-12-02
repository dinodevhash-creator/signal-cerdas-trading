from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Literal, Tuple

from app.config import INTERMARKET_FEEDS
from app.engine.indicators import compute_ema_series
from app.models import Candle, IntermarketSignalItem


@dataclass(frozen=True)
class CorrelationRule:
    symbol: str
    correlation: Literal["POSITIVE", "NEGATIVE"]
    weight: float


INTERMARKET_MAP: Dict[str, List[CorrelationRule]] = {
    "XAU/USD": [
        CorrelationRule("DXY", "NEGATIVE", 1.0),
        CorrelationRule("US10Y", "NEGATIVE", 0.8),
        CorrelationRule("XAG/USD", "POSITIVE", 1.0),
    ],
    "XAG/USD": [
        CorrelationRule("XAU/USD", "POSITIVE", 1.0),
        CorrelationRule("DXY", "NEGATIVE", 1.0),
        CorrelationRule("US10Y", "NEGATIVE", 0.7),
    ],
    "EUR/USD": [CorrelationRule("DXY", "NEGATIVE", 1.0)],
    "GBP/USD": [CorrelationRule("DXY", "NEGATIVE", 1.0)],
    "AUD/USD": [CorrelationRule("DXY", "NEGATIVE", 1.0)],
    "NZD/USD": [CorrelationRule("DXY", "NEGATIVE", 1.0)],
    "USD/JPY": [
        CorrelationRule("DXY", "POSITIVE", 1.0),
        CorrelationRule("US10Y", "POSITIVE", 0.8),
    ],
    "USD/CHF": [CorrelationRule("DXY", "POSITIVE", 1.0)],
    "USD/CAD": [CorrelationRule("DXY", "POSITIVE", 1.0)],
    "BTC/USD": [
        CorrelationRule("ETH/USD", "POSITIVE", 1.0),
        CorrelationRule("DXY", "NEGATIVE", 0.7),
    ],
    "ETH/USD": [
        CorrelationRule("BTC/USD", "POSITIVE", 1.0),
        CorrelationRule("DXY", "NEGATIVE", 0.7),
    ],
}


def get_correlated_symbols(instrument_id: str) -> List[str]:
    return [rule.symbol for rule in INTERMARKET_MAP.get(instrument_id, [])]


def _classify_asset_bias(candles: List[Candle]) -> Tuple[Literal["BULLISH", "BEARISH", "NEUTRAL"], float]:
    """Determine directional momentum of a correlated asset using Close vs EMA20 and 5-bar change."""
    if len(candles) < 22:
        return "NEUTRAL", 0.0

    closes = [c.close for c in candles]
    ema20 = compute_ema_series(closes, 20)[-1]
    curr = closes[-1]
    prev5 = closes[-6] if len(closes) >= 6 else closes[0]
    chg_pct = ((curr - prev5) / max(abs(prev5), 1e-9)) * 100.0

    if ema20 is None:
        return "NEUTRAL", round(chg_pct, 2)

    ema_diff_pct = ((curr - ema20) / max(abs(ema20), 1e-9)) * 100.0

    # Require meaningful directional tilt to avoid noise
    if ema_diff_pct > 0.04 and chg_pct > 0.03:
        return "BULLISH", round(chg_pct, 2)
    if ema_diff_pct < -0.04 and chg_pct < -0.03:
        return "BEARISH", round(chg_pct, 2)
    return "NEUTRAL", round(chg_pct, 2)


def evaluate_intermarket(
    instrument_id: str,
    intermarket_candles: Dict[str, List[Candle]],
    candidate_direction: Literal["BUY", "SELL", "WAIT"],
) -> Tuple[List[IntermarketSignalItem], int, bool, str]:
    """
    Evaluate intermarket confirmation/conflict for the target instrument.

    Returns:
      - items: list of IntermarketSignalItem for UI display
      - score_adjustment: integer adjustment to confidence (-12 to +12)
      - strong_conflict: True when correlated macro assets strongly contradict the setup
      - summary_detail: human-readable Indonesian explanation
    """
    rules = INTERMARKET_MAP.get(instrument_id, [])
    if not rules or not intermarket_candles:
        return [], 0, False, ""

    items: List[IntermarketSignalItem] = []
    support_weight = 0.0
    conflict_weight = 0.0
    total_weight = 0.0

    for rule in rules:
        series = intermarket_candles.get(rule.symbol)
        if not series or len(series) < 22:
            continue

        asset_bias, chg_pct = _classify_asset_bias(series)
        label = INTERMARKET_FEEDS.get(rule.symbol, {}).get("label", rule.symbol)

        if asset_bias == "NEUTRAL":
            implied: Literal["BULLISH", "BEARISH", "NEUTRAL"] = "NEUTRAL"
        elif rule.correlation == "POSITIVE":
            implied = asset_bias
        else:
            implied = "BEARISH" if asset_bias == "BULLISH" else "BULLISH"

        alignment: Literal["SUPPORTING", "CONFLICTING", "NEUTRAL"] = "NEUTRAL"
        if candidate_direction == "BUY":
            if implied == "BULLISH":
                alignment = "SUPPORTING"
                support_weight += rule.weight
            elif implied == "BEARISH":
                alignment = "CONFLICTING"
                conflict_weight += rule.weight
        elif candidate_direction == "SELL":
            if implied == "BEARISH":
                alignment = "SUPPORTING"
                support_weight += rule.weight
            elif implied == "BULLISH":
                alignment = "CONFLICTING"
                conflict_weight += rule.weight

        total_weight += rule.weight

        rel_text = "korelasi positif" if rule.correlation == "POSITIVE" else "korelasi negatif"
        bias_id = (
            "menguat (bullish)"
            if asset_bias == "BULLISH"
            else "melemah (bearish)"
            if asset_bias == "BEARISH"
            else "mendatar (netral)"
        )
        sign = "+" if chg_pct >= 0 else ""
        if alignment == "SUPPORTING":
            eff_text = f"mendukung skenario {candidate_direction} {instrument_id}"
        elif alignment == "CONFLICTING":
            eff_text = f"berlawanan dengan skenario {candidate_direction} {instrument_id}"
        else:
            eff_text = "belum memberi bias tambahan"

        items.append(
            IntermarketSignalItem(
                symbol=rule.symbol,
                label=label,
                correlation=rule.correlation,
                asset_bias=asset_bias,
                implied_target_bias=implied,
                change_pct=chg_pct,
                alignment=alignment,
                detail=f"{label} {bias_id} ({sign}{chg_pct:.2f}% 5-bar, {rel_text}) — {eff_text}.",
            )
        )

    if total_weight <= 0 or not items:
        return items, 0, False, ""

    net_ratio = (support_weight - conflict_weight) / total_weight
    score_adjustment = int(round(net_ratio * 12))

    # Strong macro conflict: majority of correlated weight opposes the trade AND zero/minimal support
    strong_conflict = (
        candidate_direction in ("BUY", "SELL")
        and conflict_weight >= total_weight * 0.60
        and support_weight <= conflict_weight * 0.35
    )

    supporting_names = [it.symbol for it in items if it.alignment == "SUPPORTING"]
    conflicting_names = [it.symbol for it in items if it.alignment == "CONFLICTING"]

    if supporting_names and not conflicting_names:
        summary = f"Konfirmasi intermarket kuat dari {', '.join(supporting_names)}."
    elif conflicting_names and not supporting_names:
        summary = f"Peringatan divergensi intermarket: {', '.join(conflicting_names)} bergerak berlawanan."
    elif supporting_names and conflicting_names:
        summary = (
            f"Intermarket campuran: didukung {', '.join(supporting_names)}, "
            f"namun berlawanan dengan {', '.join(conflicting_names)}."
        )
    else:
        summary = "Instrumen korelasi makro sedang netral/konsolidasi."

    return items, score_adjustment, strong_conflict, summary
