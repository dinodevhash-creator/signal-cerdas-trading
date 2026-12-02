from __future__ import annotations

from typing import List, Optional

from app.models import (
    ConfluenceItem,
    IndicatorSnapshot,
    SignalExplanation,
    StructureSnapshot,
)


def _fmt(val: Optional[float], decimals: int) -> str:
    if val is None:
        return "-"
    return f"{val:,.{decimals}f}"


def build_signal_explanation(
    *,
    instrument: str,
    timeframe: str,
    htf_timeframe: str,
    direction: str,
    current_price: float,
    entry: Optional[float],
    stop_loss: Optional[float],
    tp1: Optional[float],
    tp2: Optional[float],
    rr1: Optional[float],
    rr2: Optional[float],
    confidence: int,
    decimals: int,
    indicators: IndicatorSnapshot,
    structure: StructureSnapshot,
    confluence: List[ConfluenceItem],
    wait_reason: str = "",
) -> SignalExplanation:
    """Build deterministic Indonesian explanation strictly grounded in computed engine metrics."""

    reasons: List[str] = []
    for item in confluence:
        reasons.append(f"{item.factor}: {item.detail}")

    if direction == "BUY":
        headline = (
            f"Setup BUY {instrument} ({timeframe}) — Konfluensi Bullish {confidence}%"
        )
        summary = (
            f"Mesin mendeteksi peluang beli pada {instrument} di timeframe {timeframe} "
            f"dengan harga referensi {_fmt(entry, decimals)}, Stop Loss di {_fmt(stop_loss, decimals)}, "
            f"Target 1 di {_fmt(tp1, decimals)} (R:R 1:{rr1:.2f}), dan Target 2 di "
            f"{_fmt(tp2, decimals)} (R:R 1:{rr2:.2f}). Tren {htf_timeframe} terukur "
            f"{indicators.htf_trend} dengan RSI(14) di {indicators.rsi14:.1f}."
        )
        invalidation = (
            f"Skenario BUY batal jika candle {timeframe} ditutup tegas di bawah Stop Loss "
            f"{_fmt(stop_loss, decimals)} atau menembus support terdekat "
            f"{_fmt(structure.nearest_support, decimals)}."
        )
        checklist = [
            f"Cocokkan harga {_fmt(entry, decimals)} dengan harga & spread broker Anda saat ini.",
            f"Pasang Stop Loss di {_fmt(stop_loss, decimals)} sebelum membuka posisi.",
            "Gunakan Kalkulator Lot agar risiko per transaksi tetap di kisaran 1%–2% saldo.",
            "Hindari entry tepat beberapa menit sebelum rilis berita ekonomi berdampak tinggi.",
        ]
    elif direction == "SELL":
        headline = (
            f"Setup SELL {instrument} ({timeframe}) — Konfluensi Bearish {confidence}%"
        )
        summary = (
            f"Mesin mendeteksi peluang jual pada {instrument} di timeframe {timeframe} "
            f"dengan harga referensi {_fmt(entry, decimals)}, Stop Loss di {_fmt(stop_loss, decimals)}, "
            f"Target 1 di {_fmt(tp1, decimals)} (R:R 1:{rr1:.2f}), dan Target 2 di "
            f"{_fmt(tp2, decimals)} (R:R 1:{rr2:.2f}). Tren {htf_timeframe} terukur "
            f"{indicators.htf_trend} dengan RSI(14) di {indicators.rsi14:.1f}."
        )
        invalidation = (
            f"Skenario SELL batal jika candle {timeframe} ditutup tegas di atas Stop Loss "
            f"{_fmt(stop_loss, decimals)} atau menembus resistance terdekat "
            f"{_fmt(structure.nearest_resistance, decimals)}."
        )
        checklist = [
            f"Cocokkan harga {_fmt(entry, decimals)} dengan harga & spread broker Anda saat ini.",
            f"Pasang Stop Loss di {_fmt(stop_loss, decimals)} sebelum membuka posisi.",
            "Gunakan Kalkulator Lot agar risiko per transaksi tetap di kisaran 1%–2% saldo.",
            "Periksa jam sesi pasar (London/New York) agar likuiditas mendukung pergerakan.",
        ]
    else:
        headline = f"WAIT / Tahan Posisi pada {instrument} ({timeframe})"
        summary = (
            wait_reason
            or f"Konfluensi indikator pada {instrument} ({timeframe}) saat ini belum cukup kuat "
            f"atau rasio Risk:Reward belum ideal (harga saat ini {_fmt(current_price, decimals)}, "
            f"RSI(14) {indicators.rsi14:.1f}, struktur {structure.market_structure}). "
            f"Disarankan menunggu konfirmasi breakout atau pantulan yang lebih jelas."
        )
        invalidation = (
            f"Pantau reaksi harga di sekitar Support {_fmt(structure.nearest_support, decimals)} "
            f"atau Resistance {_fmt(structure.nearest_resistance, decimals)} sebelum mengambil keputusan."
        )
        checklist = [
            "Tidak perlu memaksakan entry saat sinyal belum terkonfirmasi.",
            f"Tunggu penutupan candle {timeframe} berikutnya atau cek instrumen lain di Signal Harian.",
            "Evaluasi ulang saat sesi pasar aktif (London/New York).",
        ]

    return SignalExplanation(
        headline=headline,
        summary=summary,
        reasons=reasons,
        invalidation=invalidation,
        checklist=checklist,
    )
