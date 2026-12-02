from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple

from app.config import InstrumentSpec, TradingStyleConfig
from app.engine.explainer import build_signal_explanation
from app.engine.indicators import (
    classify_htf_trend,
    compute_atr,
    compute_ema_series,
    compute_macd,
    compute_rsi_series,
)
from app.engine.intermarket import evaluate_intermarket
from app.engine.structure import analyze_structure
from app.models import (
    Candle,
    ConfluenceItem,
    IndicatorSnapshot,
    IntermarketSignalItem,
    SignalAnalysis,
)
from app.services.market_data import WIB_TZ, format_timestamps


def _round_price(value: float, decimals: int) -> float:
    return round(value, decimals)


def _compute_sl_tp(
    direction: Literal["BUY", "SELL"],
    entry: float,
    atr: float,
    support_levels: List[float],
    resistance_levels: List[float],
    spec: InstrumentSpec,
    htf_aligned: bool,
    is_ultra_short: bool = False,
) -> Tuple[Optional[float], Optional[float], Optional[float], str]:
    """Compute structure-anchored Stop Loss and Take Profit levels with strict validation."""
    min_pip_mult = 4 if is_ultra_short else 8
    max_pip_mult = 10 if is_ultra_short else 15
    def_pip_mult = 6 if is_ultra_short else 12
    min_sl_dist = max(atr * 0.8, spec.pip_size * min_pip_mult)
    max_sl_dist = max(atr * 3.0, spec.pip_size * max_pip_mult)
    default_sl_dist = max(atr * 1.45, spec.pip_size * def_pip_mult)

    nearest_support = support_levels[0] if support_levels else None
    nearest_resistance = resistance_levels[0] if resistance_levels else None

    if direction == "BUY":
        if nearest_support is not None and nearest_support < entry:
            candidate_sl = nearest_support - (atr * 0.35)
            sl_dist = entry - candidate_sl
            if sl_dist < min_sl_dist:
                sl_dist = min_sl_dist
            elif sl_dist > max_sl_dist:
                sl_dist = default_sl_dist
        else:
            sl_dist = default_sl_dist

        sl = _round_price(entry - sl_dist, spec.decimals)
        risk = entry - sl
        if risk <= 0:
            return None, None, None, "Jarak Stop Loss tidak valid."

        tp1_dist = risk * 1.5
        tp2_dist = risk * 2.2

        # Check major structural resistance ahead
        usable_res = [r for r in resistance_levels if (r - entry) >= risk * 1.2]
        if usable_res:
            if usable_res[0] - entry < tp1_dist * 1.1:
                tp1_dist = (usable_res[0] - entry) * 0.96
            if len(usable_res) >= 2 and (usable_res[1] - entry) <= risk * 3.2:
                tp2_dist = max(tp1_dist * 1.25, (usable_res[1] - entry) * 0.96)
        elif not htf_aligned and nearest_resistance is not None and (nearest_resistance - entry) < risk * 1.15:
            return (
                None,
                None,
                None,
                f"Setup counter-trend terhalang resistance terdekat ({nearest_resistance:.{spec.decimals}f}) dengan R:R < 1:1.15.",
            )

        tp1 = _round_price(entry + tp1_dist, spec.decimals)
        tp2 = _round_price(entry + max(tp2_dist, tp1_dist * 1.25), spec.decimals)

        if not (sl < entry < tp1 < tp2):
            return None, None, None, "Validasi urutan harga SL < Entry < TP1 < TP2 gagal."
        return sl, tp1, tp2, ""

    # SELL
    if nearest_resistance is not None and nearest_resistance > entry:
        candidate_sl = nearest_resistance + (atr * 0.35)
        sl_dist = candidate_sl - entry
        if sl_dist < min_sl_dist:
            sl_dist = min_sl_dist
        elif sl_dist > max_sl_dist:
            sl_dist = default_sl_dist
    else:
        sl_dist = default_sl_dist

    sl = _round_price(entry + sl_dist, spec.decimals)
    risk = sl - entry
    if risk <= 0:
        return None, None, None, "Jarak Stop Loss tidak valid."

    tp1_dist = risk * 1.5
    tp2_dist = risk * 2.2

    usable_sup = [s for s in support_levels if (entry - s) >= risk * 1.2]
    if usable_sup:
        if entry - usable_sup[0] < tp1_dist * 1.1:
            tp1_dist = (entry - usable_sup[0]) * 0.96
        if len(usable_sup) >= 2 and (entry - usable_sup[1]) <= risk * 3.2:
            tp2_dist = max(tp1_dist * 1.25, (entry - usable_sup[1]) * 0.96)
    elif not htf_aligned and nearest_support is not None and (entry - nearest_support) < risk * 1.15:
        return (
            None,
            None,
            None,
            f"Setup counter-trend terhalang support terdekat ({nearest_support:.{spec.decimals}f}) dengan R:R < 1:1.15.",
        )

    tp1 = _round_price(entry - tp1_dist, spec.decimals)
    tp2 = _round_price(entry - max(tp2_dist, tp1_dist * 1.25), spec.decimals)

    if not (tp2 < tp1 < entry < sl):
        return None, None, None, "Validasi urutan harga TP2 < TP1 < Entry < SL gagal."
    return sl, tp1, tp2, ""


def generate_signal(
    *,
    spec: InstrumentSpec,
    style: TradingStyleConfig,
    candles: List[Candle],
    htf_candles: List[Candle],
    data_source: str,
    is_daily: bool = False,
    intermarket_candles: Optional[Dict[str, List[Candle]]] = None,
    enable_quality_guards: bool = True,
    avoid_low_liquidity_session: bool = False,
) -> SignalAnalysis:
    """Run deterministic 4-stage Signal AI pipeline on OHLCV candles."""
    closes = [c.close for c in candles]
    current_price = _round_price(closes[-1], spec.decimals)

    ema20_full = compute_ema_series(closes, 20)
    ema50_full = compute_ema_series(closes, 50)
    ema200_full = compute_ema_series(closes, 200)
    rsi_full = compute_rsi_series(closes, 14)

    ema20 = ema20_full[-1] if ema20_full[-1] is not None else current_price
    ema50 = ema50_full[-1] if ema50_full[-1] is not None else current_price
    ema200 = ema200_full[-1] if ema200_full and ema200_full[-1] is not None else None
    rsi14 = rsi_full[-1] if rsi_full[-1] is not None else 50.0
    rsi14_prev = rsi_full[-2] if len(rsi_full) >= 2 and rsi_full[-2] is not None else rsi14
    macd_val, macd_sig, macd_hist = compute_macd(closes)
    atr14 = compute_atr(candles, 14)
    htf_trend = classify_htf_trend(htf_candles)

    indicators = IndicatorSnapshot(
        ema20=_round_price(ema20, spec.decimals),
        ema50=_round_price(ema50, spec.decimals),
        ema200=_round_price(ema200, spec.decimals) if ema200 is not None else None,
        rsi14=round(rsi14, 2),
        rsi14_prev=round(rsi14_prev, 2),
        macd=round(macd_val, max(spec.decimals, 4)),
        macd_signal=round(macd_sig, max(spec.decimals, 4)),
        macd_hist=round(macd_hist, max(spec.decimals, 4)),
        atr14=round(atr14, spec.decimals + 1),
        htf_trend=htf_trend,
    )

    structure = analyze_structure(candles, atr=atr14, decimals=spec.decimals)

    # Multi-factor deterministic scoring (total max 100 pts per side)
    bull_pts = 0
    bear_pts = 0
    confluence: List[ConfluenceItem] = []

    # 1. Higher Timeframe Trend (weight 25)
    if htf_trend == "BULLISH":
        bull_pts += 25
        confluence.append(
            ConfluenceItem(
                factor=f"Tren {style.htf_label}",
                status="BULLISH",
                weight=25,
                detail=f"Tren timeframe besar ({style.htf_label}) mengarah naik (bullish).",
            )
        )
    elif htf_trend == "BEARISH":
        bear_pts += 25
        confluence.append(
            ConfluenceItem(
                factor=f"Tren {style.htf_label}",
                status="BEARISH",
                weight=25,
                detail=f"Tren timeframe besar ({style.htf_label}) mengarah turun (bearish).",
            )
        )
    else:
        confluence.append(
            ConfluenceItem(
                factor=f"Tren {style.htf_label}",
                status="NEUTRAL",
                weight=25,
                detail=f"Tren timeframe besar ({style.htf_label}) cenderung sideways / netral.",
            )
        )

    # 2. EMA Alignment on Execution Timeframe (weight 22)
    ema_sep_tol = max(atr14 * 0.15, current_price * 0.00025)
    if abs(ema20 - ema50) < ema_sep_tol:
        confluence.append(
            ConfluenceItem(
                factor="Struktur EMA 20/50",
                status="NEUTRAL",
                weight=22,
                detail="EMA 20 dan EMA 50 berimpitan menandakan pasar sedang konsolidasi/sideways.",
            )
        )
    elif current_price > ema20 > ema50:
        bull_pts += 22
        ema_detail = (
            f"Harga ({current_price:.{spec.decimals}f}) di atas EMA 20 "
            f"({ema20:.{spec.decimals}f}) > EMA 50 ({ema50:.{spec.decimals}f})."
        )
        confluence.append(
            ConfluenceItem(factor="Struktur EMA 20/50", status="BULLISH", weight=22, detail=ema_detail)
        )
    elif current_price < ema20 < ema50:
        bear_pts += 22
        ema_detail = (
            f"Harga ({current_price:.{spec.decimals}f}) di bawah EMA 20 "
            f"({ema20:.{spec.decimals}f}) < EMA 50 ({ema50:.{spec.decimals}f})."
        )
        confluence.append(
            ConfluenceItem(factor="Struktur EMA 20/50", status="BEARISH", weight=22, detail=ema_detail)
        )
    elif ema20 > ema50:
        bull_pts += 10
        confluence.append(
            ConfluenceItem(
                factor="Struktur EMA 20/50",
                status="BULLISH",
                weight=22,
                detail="EMA 20 masih di atas EMA 50, namun harga sedang pullback menguji EMA.",
            )
        )
    else:
        bear_pts += 10
        confluence.append(
            ConfluenceItem(
                factor="Struktur EMA 20/50",
                status="BEARISH",
                weight=22,
                detail="EMA 20 masih di bawah EMA 50, namun harga sedang rebound menguji EMA.",
            )
        )

    # 3. RSI 14 Momentum & Exhaustion Filter (weight 18)
    if rsi14 <= 32 and rsi14 > rsi14_prev:
        bull_pts += 18
        confluence.append(
            ConfluenceItem(
                factor="Momentum RSI (14)",
                status="BULLISH",
                weight=18,
                detail=f"RSI di {rsi14:.1f} mulai berbalik naik dari area jenuh jual (oversold).",
            )
        )
    elif rsi14 >= 68 and rsi14 < rsi14_prev:
        bear_pts += 18
        confluence.append(
            ConfluenceItem(
                factor="Momentum RSI (14)",
                status="BEARISH",
                weight=18,
                detail=f"RSI di {rsi14:.1f} mulai berbalik turun dari area jenuh beli (overbought).",
            )
        )
    elif 50 < rsi14 < 70:
        bull_pts += 14
        confluence.append(
            ConfluenceItem(
                factor="Momentum RSI (14)",
                status="BULLISH",
                weight=18,
                detail=f"RSI di {rsi14:.1f} berada di zona momentum bullish sehat (belum jenuh beli).",
            )
        )
    elif 30 < rsi14 < 50:
        bear_pts += 14
        confluence.append(
            ConfluenceItem(
                factor="Momentum RSI (14)",
                status="BEARISH",
                weight=18,
                detail=f"RSI di {rsi14:.1f} berada di zona momentum bearish sehat (belum jenuh jual).",
            )
        )
    else:
        confluence.append(
            ConfluenceItem(
                factor="Momentum RSI (14)",
                status="NEUTRAL",
                weight=18,
                detail=f"RSI di {rsi14:.1f} berada di area netral/ekstrem tanpa konfirmasi pembalikan.",
            )
        )

    # 4. MACD Momentum (weight 15)
    if macd_val > macd_sig and macd_hist > 0:
        bull_pts += 15
        confluence.append(
            ConfluenceItem(
                factor="MACD (12, 26, 9)",
                status="BULLISH",
                weight=15,
                detail="Garis MACD di atas garis sinyal dengan histogram positif.",
            )
        )
    elif macd_val < macd_sig and macd_hist < 0:
        bear_pts += 15
        confluence.append(
            ConfluenceItem(
                factor="MACD (12, 26, 9)",
                status="BEARISH",
                weight=15,
                detail="Garis MACD di bawah garis sinyal dengan histogram negatif.",
            )
        )
    else:
        confluence.append(
            ConfluenceItem(
                factor="MACD (12, 26, 9)",
                status="NEUTRAL",
                weight=15,
                detail="Momentum MACD sedang mendatar / transisi.",
            )
        )

    # 5. Market Structure & Candle Confirmation (weight 20)
    struct_status: Literal["BULLISH", "BEARISH", "NEUTRAL"] = "NEUTRAL"
    struct_detail = f"Struktur pasar {structure.market_structure}; pola terbaru: {structure.candle_pattern}."
    if structure.market_structure == "UPTREND":
        bull_pts += 14
        struct_status = "BULLISH"
    elif structure.market_structure == "DOWNTREND":
        bear_pts += 14
        struct_status = "BEARISH"

    if "Bullish" in structure.candle_pattern:
        bull_pts += 6
        if struct_status == "NEUTRAL":
            struct_status = "BULLISH"
    elif "Bearish" in structure.candle_pattern:
        bear_pts += 6
        if struct_status == "NEUTRAL":
            struct_status = "BEARISH"

    confluence.append(
        ConfluenceItem(
            factor="Struktur & Price Action",
            status=struct_status,
            weight=20,
            detail=struct_detail,
        )
    )

    # Decide candidate direction
    score_diff = bull_pts - bear_pts
    direction: Literal["BUY", "SELL", "WAIT"] = "WAIT"
    confidence = max(bull_pts, bear_pts)
    wait_reason = ""

    if bull_pts >= 52 and score_diff >= 18:
        direction = "BUY"
        confidence = min(95, max(55, bull_pts))
    elif bear_pts >= 52 and (-score_diff) >= 18:
        direction = "SELL"
        confidence = min(95, max(55, bear_pts))
    else:
        direction = "WAIT"
        confidence = min(50, max(25, abs(score_diff) + 25))
        wait_reason = (
            f"Skor konfluensi bullish ({bull_pts}/100) dan bearish ({bear_pts}/100) masih terlalu berimbang "
            f"atau belum mencapai ambang minimal. Lebih aman menunggu konfirmasi arah pasar."
        )

    # Guard against chasing deeply overbought/oversold extremes
    if direction == "BUY" and rsi14 >= 76:
        direction = "WAIT"
        confidence = min(confidence, 48)
        wait_reason = (
            f"RSI(14) sudah sangat jenuh beli ({rsi14:.1f} >= 76). "
            f"Risiko pullback tinggi jika mengejar BUY di puncak; tunggu koreksi ke area support/EMA 20."
        )
    elif direction == "SELL" and rsi14 <= 24:
        direction = "WAIT"
        confidence = min(confidence, 48)
        wait_reason = (
            f"RSI(14) sudah sangat jenuh jual ({rsi14:.1f} <= 24). "
            f"Risiko pantulan tinggi jika mengejar SELL di dasar; tunggu pullback ke area resistance/EMA 20."
        )

    # Intermarket correlation evaluation (always computed when macro candles are provided)
    intermarket_items: List[IntermarketSignalItem] = []
    im_adj = 0
    im_strong_conflict = False
    im_summary = ""
    if intermarket_candles:
        intermarket_items, im_adj, im_strong_conflict, im_summary = evaluate_intermarket(
            instrument_id=spec.id,
            intermarket_candles=intermarket_candles,
            candidate_direction=direction,
        )
        if intermarket_items:
            im_status: Literal["BULLISH", "BEARISH", "NEUTRAL"] = "NEUTRAL"
            if direction == "BUY":
                im_status = "BULLISH" if im_adj > 0 else "BEARISH" if im_adj < 0 else "NEUTRAL"
            elif direction == "SELL":
                im_status = "BEARISH" if im_adj > 0 else "BULLISH" if im_adj < 0 else "NEUTRAL"
            confluence.append(
                ConfluenceItem(
                    factor="Konfirmasi Intermarket",
                    status=im_status,
                    weight=12,
                    detail=im_summary,
                )
            )
            if direction in ("BUY", "SELL"):
                confidence = min(96, max(45, confidence + im_adj))

    # Low-liquidity WIB session check for non-crypto intraday/scalping timeframes (01.00–06.59 WIB)
    session_warning = ""
    last_bar_hour_wib = (
        datetime.fromtimestamp(candles[-1].time, tz=timezone.utc).astimezone(WIB_TZ).hour
    )
    is_low_liq_wib = (
        spec.category != "Crypto"
        and style.is_intraday_session_sensitive
        and 1 <= last_bar_hour_wib < 7
    )
    if is_low_liq_wib:
        session_warning = (
            "Perhatian Sesi Tipis (01.00–06.59 WIB): Likuiditas pasar sedang rendah; "
            "hasil backtest menunjukkan tingkat false breakout lebih tinggi dibanding sesi Asia/London/NY."
        )

    # Empirical quality guards (toggleable for clean A/B backtest verification)
    if enable_quality_guards and direction in ("BUY", "SELL"):
        # 1. Strong intermarket macro headwind filter
        if im_strong_conflict:
            direction = "WAIT"
            confidence = min(confidence, 48)
            wait_reason = (
                f"{im_summary} Sinyal ditahan (WAIT) untuk menghindari false breakout melawan arus makro."
            )

        # 2. Strict HTF counter-trend guard on intraday/scalping timeframes
        elif style.is_intraday_session_sensitive and (
            (direction == "BUY" and htf_trend == "BEARISH" and rsi14 > 28)
            or (direction == "SELL" and htf_trend == "BULLISH" and rsi14 < 72)
        ):
            direction = "WAIT"
            confidence = min(confidence, 47)
            wait_reason = (
                f"Setup {style.timeframe_label} berlawanan arah tren besar {style.htf_label} ({htf_trend}) "
                f"tanpa kondisi ekstrem RSI. Lebih aman menunggu sinyal searah tren utama."
            )

        # 3. Anti-overextension guard relative to EMA 20
        elif atr14 > 0 and (
            (direction == "BUY" and (current_price - ema20) > atr14 * 2.2)
            or (direction == "SELL" and (ema20 - current_price) > atr14 * 2.2)
        ):
            direction = "WAIT"
            confidence = min(confidence, 46)
            wait_reason = (
                f"Harga sudah terlalu jauh dari EMA 20 (> 2,2 × ATR). "
                f"Risiko pullback tinggi jika mengejar harga; tunggu koreksi mendekati EMA 20."
            )

        # 4. Optional low-liquidity WIB session gate
        elif avoid_low_liquidity_session and is_low_liq_wib:
            direction = "WAIT"
            confidence = min(confidence, 45)
            wait_reason = session_warning

    entry: Optional[float] = None
    stop_loss: Optional[float] = None
    tp1: Optional[float] = None
    tp2: Optional[float] = None
    sl_pips: Optional[float] = None
    tp1_pips: Optional[float] = None
    tp2_pips: Optional[float] = None
    rr1: Optional[float] = None
    rr2: Optional[float] = None

    if direction in ("BUY", "SELL"):
        entry = current_price
        htf_aligned = (direction == "BUY" and htf_trend == "BULLISH") or (
            direction == "SELL" and htf_trend == "BEARISH"
        )
        sl_val, tp1_val, tp2_val, err_msg = _compute_sl_tp(
            direction=direction,
            entry=entry,
            atr=atr14,
            support_levels=structure.support_levels,
            resistance_levels=structure.resistance_levels,
            spec=spec,
            htf_aligned=htf_aligned,
            is_ultra_short=style.is_ultra_short,
        )
        if err_msg or sl_val is None or tp1_val is None or tp2_val is None:
            direction = "WAIT"
            entry = None
            confidence = min(confidence, 45)
            wait_reason = err_msg or "Level SL/TP tidak memenuhi validasi manajemen risiko."
        else:
            stop_loss = sl_val
            tp1 = tp1_val
            tp2 = tp2_val
            risk_dist = abs(entry - stop_loss)
            reward1 = abs(tp1 - entry)
            reward2 = abs(tp2 - entry)
            sl_pips = round(risk_dist / spec.pip_size, 1)
            tp1_pips = round(reward1 / spec.pip_size, 1)
            tp2_pips = round(reward2 / spec.pip_size, 1)
            rr1 = round(reward1 / risk_dist, 2)
            rr2 = round(reward2 / risk_dist, 2)

    explanation = build_signal_explanation(
        instrument=spec.id,
        timeframe=style.timeframe_label,
        htf_timeframe=style.htf_label,
        direction=direction,
        current_price=current_price,
        entry=entry,
        stop_loss=stop_loss,
        tp1=tp1,
        tp2=tp2,
        rr1=rr1,
        rr2=rr2,
        confidence=confidence,
        decimals=spec.decimals,
        indicators=indicators,
        structure=structure,
        confluence=confluence,
        wait_reason=wait_reason,
    )

    fetched_utc, fetched_wib = format_timestamps()

    # Slice last 100 candles + matching EMA series for clean chart rendering
    chart_start = max(0, len(candles) - 100)
    chart_candles = candles[chart_start:]
    ema20_chart = [
        {"time": candles[i].time, "value": _round_price(ema20_full[i], spec.decimals)}
        for i in range(chart_start, len(candles))
        if ema20_full[i] is not None
    ]
    ema50_chart = [
        {"time": candles[i].time, "value": _round_price(ema50_full[i], spec.decimals)}
        for i in range(chart_start, len(candles))
        if ema50_full[i] is not None
    ]

    return SignalAnalysis(
        instrument=spec.id,
        display_name=spec.display_name,
        category=spec.category,
        style=style.id,
        timeframe=style.timeframe_label,
        htf_timeframe=style.htf_label,
        direction=direction,
        current_price=current_price,
        entry=entry,
        stop_loss=stop_loss,
        take_profit_1=tp1,
        take_profit_2=tp2,
        sl_pips=sl_pips,
        tp1_pips=tp1_pips,
        tp2_pips=tp2_pips,
        risk_reward_1=rr1,
        risk_reward_2=rr2,
        confidence=confidence,
        decimals=spec.decimals,
        pip_size=spec.pip_size,
        data_source=data_source,
        data_note=spec.data_note,
        session_warning=session_warning,
        fetched_at_utc=fetched_utc,
        fetched_at_wib=fetched_wib,
        indicators=indicators,
        structure=structure,
        confluence=confluence,
        intermarket=intermarket_items,
        explanation=explanation,
        candles=chart_candles,
        ema20_series=ema20_chart,
        ema50_series=ema50_chart,
        is_daily=is_daily,
    )
