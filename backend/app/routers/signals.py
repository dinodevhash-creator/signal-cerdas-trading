from __future__ import annotations

import asyncio
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query

from app.config import DAILY_SIGNAL_INSTRUMENTS, INSTRUMENTS, TRADING_STYLES, resolve_style
from app.db.storage import storage
from app.engine.backtester import run_walk_forward_backtest
from app.engine.intermarket import get_correlated_symbols
from app.engine.signal_engine import generate_signal
from app.models import (
    AnalyzeRequest,
    BacktestRequest,
    BacktestResult,
    BenchmarkSummaryItem,
    GoldDeepBacktestResult,
    GoldMatrixRow,
    HistoryItem,
    SignalAnalysis,
    SignalStatusCheck,
    SpreadSensitivityItem,
)
from app.services.market_data import (
    WIB_TZ,
    MarketDataError,
    fetch_candles,
    fetch_intermarket_candles,
    fetch_latest_price,
    format_timestamps,
)

router = APIRouter(prefix="/api/signals", tags=["signals"])


async def _run_single_analysis(
    instrument_id: str,
    style_id: str,
    force_refresh: bool = False,
    is_daily: bool = False,
) -> SignalAnalysis:
    spec = INSTRUMENTS.get(instrument_id)
    if not spec:
        raise HTTPException(status_code=400, detail=f"Instrumen tidak didukung: {instrument_id}")

    style = resolve_style(style_id)
    if not style:
        raise HTTPException(status_code=400, detail=f"Timeframe / gaya tidak didukung: {style_id}")

    try:
        candles, source_label = await fetch_candles(
            instrument_id=spec.id,
            interval=style.yahoo_interval,
            range_str=style.yahoo_range,
            ttl_seconds=style.cache_ttl_seconds,
            force_refresh=force_refresh,
        )
        if style.htf_interval == style.yahoo_interval and style.htf_range == style.yahoo_range:
            htf_candles = candles
        else:
            htf_candles, _ = await fetch_candles(
                instrument_id=spec.id,
                interval=style.htf_interval,
                range_str=style.htf_range,
                ttl_seconds=max(style.cache_ttl_seconds * 2, 180),
                force_refresh=force_refresh,
            )
    except MarketDataError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    corr_symbols = get_correlated_symbols(spec.id)
    intermarket_candles = await fetch_intermarket_candles(
        symbols=corr_symbols,
        interval=style.intermarket_interval,
        range_str=style.intermarket_range,
        ttl_seconds=max(style.cache_ttl_seconds * 2, 180),
        force_refresh=force_refresh,
    )

    analysis = generate_signal(
        spec=spec,
        style=style,
        candles=candles,
        htf_candles=htf_candles,
        data_source=source_label,
        is_daily=is_daily,
        intermarket_candles=intermarket_candles,
        enable_quality_guards=True,
    )
    daily_date = datetime.now(WIB_TZ).strftime("%Y-%m-%d") if is_daily else None
    saved_id = storage.save_signal(analysis, daily_date_wib=daily_date)
    analysis.id = saved_id
    return analysis


@router.post("/analyze", response_model=SignalAnalysis)
async def analyze_signal(req: AnalyzeRequest) -> SignalAnalysis:
    """Run on-demand Signal AI analysis for the selected instrument and trading style."""
    return await _run_single_analysis(
        instrument_id=req.instrument,
        style_id=req.style,
        force_refresh=req.force_refresh,
        is_daily=False,
    )


@router.get("/daily", response_model=List[SignalAnalysis])
async def get_daily_signals(
    force_refresh: bool = Query(default=False),
) -> List[SignalAnalysis]:
    """Return today's WIB daily signals for major instruments (cached daily unless refreshed)."""
    today_wib = datetime.now(WIB_TZ).strftime("%Y-%m-%d")
    if not force_refresh:
        cached = storage.get_daily_signals(today_wib)
        cached_instruments = {s.instrument for s in cached}
        if len(cached) == len(DAILY_SIGNAL_INSTRUMENTS) and cached_instruments == set(
            DAILY_SIGNAL_INSTRUMENTS
        ):
            return cached

    valid_signals: List[SignalAnalysis] = []
    for inst in DAILY_SIGNAL_INSTRUMENTS:
        try:
            sig = await _run_single_analysis(
                instrument_id=inst,
                style_id="intraday",
                force_refresh=force_refresh,
                is_daily=True,
            )
            valid_signals.append(sig)
        except HTTPException:
            continue

    if not valid_signals:
        raise HTTPException(
            status_code=502,
            detail="Gagal memuat Signal Harian dari sumber data pasar. Silakan coba lagi.",
        )
    return valid_signals


@router.get("/history", response_model=List[HistoryItem])
async def list_history(
    instrument: Optional[str] = Query(default=None),
    direction: Optional[str] = Query(default=None),
    limit: int = Query(default=40, ge=1, le=200),
) -> List[HistoryItem]:
    """Return stored analysis history (retained up to 30 days)."""
    return storage.list_history(instrument=instrument, direction=direction, limit=limit)


@router.get("/history/{history_id}", response_model=SignalAnalysis)
async def get_history_detail(history_id: int) -> SignalAnalysis:
    record = storage.get_signal_by_id(history_id)
    if not record:
        raise HTTPException(status_code=404, detail="Riwayat analisa tidak ditemukan.")
    return record


@router.delete("/history/{history_id}")
async def delete_history_item(history_id: int) -> dict:
    deleted = storage.delete_signal(history_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Riwayat analisa tidak ditemukan.")
    return {"deleted": True, "id": history_id}


@router.get("/history/{history_id}/status", response_model=SignalStatusCheck)
async def check_signal_status(history_id: int) -> SignalStatusCheck:
    """Compare stored signal levels against current live market price for manual evaluation."""
    record = storage.get_signal_by_id(history_id)
    if not record:
        raise HTTPException(status_code=404, detail="Riwayat analisa tidak ditemukan.")

    try:
        live_price, _ = await fetch_latest_price(record.instrument, force_refresh=True)
    except MarketDataError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    live_price = round(live_price, record.decimals)
    _, checked_wib = format_timestamps()

    if record.direction == "WAIT" or record.entry is None:
        return SignalStatusCheck(
            history_id=history_id,
            instrument=record.instrument,
            direction="WAIT",
            entry=None,
            stop_loss=None,
            take_profit_1=None,
            take_profit_2=None,
            live_price=live_price,
            pips_diff=None,
            status="WAIT_SIGNAL",
            status_label="Sinyal WAIT (tanpa entry)",
            checked_at_wib=checked_wib,
        )

    if record.direction == "BUY":
        diff = live_price - record.entry
        pips_diff = round(diff / record.pip_size, 1)
        if record.take_profit_2 is not None and live_price >= record.take_profit_2:
            status = "HIT_TP2"
            label = f"Mencapai / melewati TP2 (+{pips_diff} pip)"
        elif record.take_profit_1 is not None and live_price >= record.take_profit_1:
            status = "HIT_TP1"
            label = f"Mencapai / melewati TP1 (+{pips_diff} pip)"
        elif record.stop_loss is not None and live_price <= record.stop_loss:
            status = "HIT_SL"
            label = f"Menyentuh area Stop Loss ({pips_diff} pip)"
        elif diff >= 0:
            status = "RUNNING_PROFIT"
            label = f"Berjalan profit (+{pips_diff} pip)"
        else:
            status = "RUNNING_LOSS"
            label = f"Floating minus ({pips_diff} pip)"
    else:
        diff = record.entry - live_price
        pips_diff = round(diff / record.pip_size, 1)
        if record.take_profit_2 is not None and live_price <= record.take_profit_2:
            status = "HIT_TP2"
            label = f"Mencapai / melewati TP2 (+{pips_diff} pip)"
        elif record.take_profit_1 is not None and live_price <= record.take_profit_1:
            status = "HIT_TP1"
            label = f"Mencapai / melewati TP1 (+{pips_diff} pip)"
        elif record.stop_loss is not None and live_price >= record.stop_loss:
            status = "HIT_SL"
            label = f"Menyentuh area Stop Loss ({pips_diff} pip)"
        elif diff >= 0:
            status = "RUNNING_PROFIT"
            label = f"Berjalan profit (+{pips_diff} pip)"
        else:
            status = "RUNNING_LOSS"
            label = f"Floating minus ({pips_diff} pip)"

    return SignalStatusCheck(
        history_id=history_id,
        instrument=record.instrument,
        direction=record.direction,
        entry=record.entry,
        stop_loss=record.stop_loss,
        take_profit_1=record.take_profit_1,
        take_profit_2=record.take_profit_2,
        live_price=live_price,
        pips_diff=pips_diff,
        status=status,
        status_label=label,
        checked_at_wib=checked_wib,
    )


async def _run_instrument_backtest(req: BacktestRequest) -> BacktestResult:
    spec = INSTRUMENTS.get(req.instrument)
    if not spec:
        raise HTTPException(status_code=400, detail=f"Instrumen tidak didukung: {req.instrument}")

    style = resolve_style(req.style)
    if not style:
        raise HTTPException(status_code=400, detail=f"Timeframe tidak didukung: {req.style}")

    try:
        candles, source_label = await fetch_candles(
            instrument_id=spec.id,
            interval=style.yahoo_interval,
            range_str=style.backtest_range,
            ttl_seconds=600,
            force_refresh=False,
        )
        if style.htf_interval == style.yahoo_interval and style.backtest_htf_range == style.backtest_range:
            htf_candles = candles
        else:
            htf_candles, _ = await fetch_candles(
                instrument_id=spec.id,
                interval=style.htf_interval,
                range_str=style.backtest_htf_range,
                ttl_seconds=600,
                force_refresh=False,
            )
    except MarketDataError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    intermarket_series = None
    if req.use_intermarket_filter:
        corr_symbols = get_correlated_symbols(spec.id)
        intermarket_series = await fetch_intermarket_candles(
            symbols=corr_symbols,
            interval=style.intermarket_interval,
            range_str=style.backtest_intermarket_range,
            ttl_seconds=600,
            force_refresh=False,
        )

    try:
        return run_walk_forward_backtest(
            spec=spec,
            style=style,
            candles=candles,
            htf_candles=htf_candles,
            data_source=source_label,
            exit_mode=req.exit_mode,
            account_type=req.account_type,
            initial_balance=req.initial_balance,
            risk_percent=req.risk_percent,
            include_spread=req.include_spread,
            intermarket_series=intermarket_series,
            enable_quality_guards=req.use_intermarket_filter,
            avoid_low_liquidity_session=req.avoid_low_liquidity_session,
            max_hold_bars=req.max_hold_bars,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/backtest", response_model=BacktestResult)
async def backtest_signal(req: BacktestRequest) -> BacktestResult:
    """Run conservative zero-look-ahead walk-forward backtest on historical OHLCV candles."""
    return await _run_instrument_backtest(req)


@router.get("/backtest/benchmark", response_model=List[BenchmarkSummaryItem])
async def benchmark_major_instruments(
    style: str = Query(default="h1"),
    exit_mode: str = Query(default="PARTIAL_BE"),
    initial_balance: float = Query(default=1000.0, gt=0),
    risk_percent: float = Query(default=1.0, gt=0, le=10.0),
    include_spread: bool = Query(default=True),
    use_intermarket_filter: bool = Query(default=True),
    avoid_low_liquidity_session: bool = Query(default=False),
) -> List[BenchmarkSummaryItem]:
    """Run walk-forward backtest summary across the 5 primary instruments."""
    resolved = resolve_style(style)
    if not resolved:
        raise HTTPException(status_code=400, detail=f"Timeframe tidak didukung: {style}")
    if exit_mode not in ("PARTIAL_BE", "TP1_CONSERVATIVE", "TP2_FULL"):
        raise HTTPException(status_code=400, detail=f"Mode exit tidak didukung: {exit_mode}")

    summaries: List[BenchmarkSummaryItem] = []
    for inst in DAILY_SIGNAL_INSTRUMENTS:
        try:
            req = BacktestRequest(
                instrument=inst,
                style=resolved.id,  # type: ignore[arg-type]
                exit_mode=exit_mode,  # type: ignore[arg-type]
                initial_balance=initial_balance,
                risk_percent=risk_percent,
                include_spread=include_spread,
                use_intermarket_filter=use_intermarket_filter,
                avoid_low_liquidity_session=avoid_low_liquidity_session,
            )
            res = await _run_instrument_backtest(req)
            summaries.append(
                BenchmarkSummaryItem(
                    instrument=res.instrument,
                    display_name=res.display_name,
                    style=res.style,
                    timeframe=res.timeframe,
                    period_start_wib=res.period_start_wib,
                    period_end_wib=res.period_end_wib,
                    total_trades=res.metrics.total_trades,
                    win_rate=res.metrics.win_rate,
                    profit_factor=res.metrics.profit_factor,
                    expectancy_r=res.metrics.expectancy_r,
                    net_profit_usd=res.metrics.net_profit_usd,
                    net_profit_percent=res.metrics.net_profit_percent,
                    max_drawdown_percent=res.metrics.max_drawdown_percent,
                    max_consecutive_losses=res.metrics.max_consecutive_losses,
                    spread_pips_used=res.spread_pips_used,
                )
            )
        except HTTPException:
            continue

    if not summaries:
        raise HTTPException(status_code=502, detail="Gagal menjalankan benchmark data historis.")
    return summaries


@router.get("/backtest/gold-deep", response_model=GoldDeepBacktestResult)
async def gold_deep_backtest(
    initial_balance: float = Query(default=1000.0, gt=0),
    risk_percent: float = Query(default=1.0, gt=0, le=10.0),
    use_intermarket_filter: bool = Query(default=True),
    avoid_low_liquidity_session: bool = Query(default=False),
) -> GoldDeepBacktestResult:
    """Run deep Gold (XAU/USD) audit across M5, M15, M30, H1, H4, D1, W1 + spread stress test + WIB sessions."""
    spec = INSTRUMENTS["XAU/USD"]
    corr_symbols = get_correlated_symbols(spec.id)
    audit_styles = ("m5", "m15", "m30", "h1", "h4", "d1", "w1")
    full_exit_styles = {"m15", "h1", "h4", "d1"}
    styles_data = {}

    try:
        for style_id in audit_styles:
            style_cfg = TRADING_STYLES[style_id]
            candles, src = await fetch_candles(
                instrument_id=spec.id,
                interval=style_cfg.yahoo_interval,
                range_str=style_cfg.backtest_range,
                ttl_seconds=600,
                force_refresh=False,
            )
            if style_cfg.htf_interval == style_cfg.yahoo_interval and style_cfg.backtest_htf_range == style_cfg.backtest_range:
                htf_candles = candles
            else:
                htf_candles, _ = await fetch_candles(
                    instrument_id=spec.id,
                    interval=style_cfg.htf_interval,
                    range_str=style_cfg.backtest_htf_range,
                    ttl_seconds=600,
                    force_refresh=False,
                )
            im_series = None
            if use_intermarket_filter:
                im_series = await fetch_intermarket_candles(
                    symbols=corr_symbols,
                    interval=style_cfg.intermarket_interval,
                    range_str=style_cfg.backtest_intermarket_range,
                    ttl_seconds=600,
                    force_refresh=False,
                )
            styles_data[style_id] = (style_cfg, candles, htf_candles, src, im_series)
    except MarketDataError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    matrix: List[GoldMatrixRow] = []
    baseline_results = {}

    for style_id in audit_styles:
        style_cfg, candles, htf_candles, src, im_series = styles_data[style_id]
        exits = ("PARTIAL_BE", "TP1_CONSERVATIVE", "TP2_FULL") if style_id in full_exit_styles else ("PARTIAL_BE",)
        for exit_mode in exits:
            res = run_walk_forward_backtest(
                spec=spec,
                style=style_cfg,
                candles=candles,
                htf_candles=htf_candles,
                data_source=src,
                exit_mode=exit_mode,  # type: ignore[arg-type]
                initial_balance=initial_balance,
                risk_percent=risk_percent,
                include_spread=True,
                intermarket_series=im_series,
                enable_quality_guards=use_intermarket_filter,
                avoid_low_liquidity_session=avoid_low_liquidity_session,
                max_hold_bars=48,
            )
            if exit_mode == "PARTIAL_BE":
                baseline_results[style_id] = res
            matrix.append(
                GoldMatrixRow(
                    style=style_id,
                    timeframe=style_cfg.timeframe_label,
                    exit_mode=exit_mode,
                    period_start_wib=res.period_start_wib,
                    period_end_wib=res.period_end_wib,
                    total_trades=res.metrics.total_trades,
                    win_rate=res.metrics.win_rate,
                    profit_factor=res.metrics.profit_factor,
                    expectancy_r=res.metrics.expectancy_r,
                    net_profit_usd=res.metrics.net_profit_usd,
                    net_profit_percent=res.metrics.net_profit_percent,
                    max_drawdown_percent=res.metrics.max_drawdown_percent,
                    max_consecutive_losses=res.metrics.max_consecutive_losses,
                )
            )

    # Spread stress test on Intraday H1 PARTIAL_BE
    i_cfg, i_candles, i_htf, i_src, i_im = styles_data["h1"]
    spread_profiles = [
        ("ECN / Raw Spread (Tipis)", 1.5),
        ("Standar Normal (Baseline)", 2.5),
        ("Standar Volatil (Lebar)", 4.0),
    ]
    spread_items: List[SpreadSensitivityItem] = []
    for label, sp_pips in spread_profiles:
        sp_res = run_walk_forward_backtest(
            spec=spec,
            style=i_cfg,
            candles=i_candles,
            htf_candles=i_htf,
            data_source=i_src,
            exit_mode="PARTIAL_BE",
            initial_balance=initial_balance,
            risk_percent=risk_percent,
            include_spread=True,
            spread_pips_override=sp_pips,
            intermarket_series=i_im,
            enable_quality_guards=use_intermarket_filter,
            avoid_low_liquidity_session=avoid_low_liquidity_session,
            max_hold_bars=48,
        )
        spread_items.append(
            SpreadSensitivityItem(
                label=label,
                spread_pips=sp_pips,
                spread_usd_per_oz=round(sp_pips * spec.pip_size, 2),
                total_trades=sp_res.metrics.total_trades,
                win_rate=sp_res.metrics.win_rate,
                profit_factor=sp_res.metrics.profit_factor,
                expectancy_r=sp_res.metrics.expectancy_r,
                net_profit_usd=sp_res.metrics.net_profit_usd,
                net_profit_percent=sp_res.metrics.net_profit_percent,
                max_drawdown_percent=sp_res.metrics.max_drawdown_percent,
            )
        )

    _, gen_wib = format_timestamps()
    return GoldDeepBacktestResult(
        instrument="XAU/USD",
        initial_balance=initial_balance,
        risk_percent=risk_percent,
        generated_at_wib=gen_wib,
        matrix=matrix,
        spread_sensitivity_intraday=spread_items,
        intraday_sessions=baseline_results["h1"].session_buckets,
        scalping_sessions=baseline_results["m15"].session_buckets,
        intraday_directions=baseline_results["h1"].direction_buckets,
        swing_directions=baseline_results["d1"].direction_buckets,
        scalping_directions=baseline_results["m15"].direction_buckets,
        intraday_confidence=baseline_results["h1"].confidence_buckets,
        swing_confidence=baseline_results["d1"].confidence_buckets,
    )


