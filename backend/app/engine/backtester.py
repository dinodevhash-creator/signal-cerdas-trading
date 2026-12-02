from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional, Tuple

from app.config import InstrumentSpec, TradingStyleConfig
from app.engine.signal_engine import generate_signal
from app.models import (
    BacktestMetrics,
    BacktestResult,
    BacktestTrade,
    Candle,
    ConfidenceBucket,
    DirectionBucket,
    EquityPoint,
    SessionBucket,
)
from app.services.market_data import WIB_TZ, format_timestamps

ExitMode = Literal["PARTIAL_BE", "TP1_CONSERVATIVE", "TP2_FULL"]

WIB_SESSION_DEFS = [
    ("Asia / Tokyo", "07.00–14.59 WIB"),
    ("London", "15.00–19.59 WIB"),
    ("Overlap London–NY", "20.00–00.59 WIB"),
    ("Late NY / Sydney", "01.00–06.59 WIB"),
]


def classify_wib_session(ts: int) -> Tuple[str, str]:
    """Classify a UTC unix timestamp into Indonesian WIB trading session buckets."""
    hour = datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(WIB_TZ).hour
    if 7 <= hour < 15:
        return WIB_SESSION_DEFS[0]
    if 15 <= hour < 20:
        return WIB_SESSION_DEFS[1]
    if hour >= 20 or hour < 1:
        return WIB_SESSION_DEFS[2]
    return WIB_SESSION_DEFS[3]


def _ts_to_wib(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(WIB_TZ).strftime(
        "%d %b %Y, %H:%M WIB"
    )


def _simulate_single_trade(
    *,
    direction: Literal["BUY", "SELL"],
    entry: float,
    sl: float,
    tp1: float,
    tp2: float,
    future_candles: List[Candle],
    exit_mode: ExitMode,
    pip_size: float,
    spread_pips: float,
    max_hold_bars: int,
) -> Tuple[int, float, Literal["TP2", "TP1", "TP1_BE", "SL", "EXPIRED_PROFIT", "EXPIRED_LOSS"], float, float]:
    """
    Simulate trade outcome bar-by-bar with conservative worst-case intrabar ordering:
    if a single bar touches both Stop Loss and Take Profit, Stop Loss is always assumed hit first.

    Returns: (exit_offset_bars, exit_price, outcome, net_pips, r_multiple)
    """
    risk_price = abs(entry - sl)
    risk_pips = max(risk_price / pip_size, 1e-6)
    limit = min(len(future_candles), max_hold_bars)

    tp1_hit = False
    current_sl = sl

    for offset in range(limit):
        bar = future_candles[offset]
        hold = offset + 1

        if direction == "BUY":
            # Worst-case: check Stop Loss / Breakeven BEFORE Take Profit on the same candle
            if bar.low <= current_sl:
                if tp1_hit and exit_mode == "PARTIAL_BE":
                    # 50% closed at TP1, 50% stopped at Breakeven (entry)
                    tp1_pips = (tp1 - entry) / pip_size
                    gross_pips = 0.5 * tp1_pips
                    net_pips = gross_pips - spread_pips
                    return hold, entry, "TP1_BE", net_pips, net_pips / risk_pips
                gross_pips = -risk_pips
                net_pips = gross_pips - spread_pips
                return hold, sl, "SL", net_pips, net_pips / risk_pips

            if exit_mode == "TP1_CONSERVATIVE":
                if bar.high >= tp1:
                    gross_pips = (tp1 - entry) / pip_size
                    net_pips = gross_pips - spread_pips
                    return hold, tp1, "TP1", net_pips, net_pips / risk_pips
            elif exit_mode == "TP2_FULL":
                if bar.high >= tp2:
                    gross_pips = (tp2 - entry) / pip_size
                    net_pips = gross_pips - spread_pips
                    return hold, tp2, "TP2", net_pips, net_pips / risk_pips
            else:  # PARTIAL_BE
                if not tp1_hit and bar.high >= tp1:
                    tp1_hit = True
                    current_sl = entry
                    if bar.high >= tp2:
                        gross_pips = 0.5 * ((tp1 - entry) / pip_size) + 0.5 * ((tp2 - entry) / pip_size)
                        net_pips = gross_pips - spread_pips
                        return hold, tp2, "TP2", net_pips, net_pips / risk_pips
                elif tp1_hit and bar.high >= tp2:
                    gross_pips = 0.5 * ((tp1 - entry) / pip_size) + 0.5 * ((tp2 - entry) / pip_size)
                    net_pips = gross_pips - spread_pips
                    return hold, tp2, "TP2", net_pips, net_pips / risk_pips

        else:  # SELL
            # Worst-case: check Stop Loss / Breakeven BEFORE Take Profit on the same candle
            if bar.high >= current_sl:
                if tp1_hit and exit_mode == "PARTIAL_BE":
                    tp1_pips = (entry - tp1) / pip_size
                    gross_pips = 0.5 * tp1_pips
                    net_pips = gross_pips - spread_pips
                    return hold, entry, "TP1_BE", net_pips, net_pips / risk_pips
                gross_pips = -risk_pips
                net_pips = gross_pips - spread_pips
                return hold, sl, "SL", net_pips, net_pips / risk_pips

            if exit_mode == "TP1_CONSERVATIVE":
                if bar.low <= tp1:
                    gross_pips = (entry - tp1) / pip_size
                    net_pips = gross_pips - spread_pips
                    return hold, tp1, "TP1", net_pips, net_pips / risk_pips
            elif exit_mode == "TP2_FULL":
                if bar.low <= tp2:
                    gross_pips = (entry - tp2) / pip_size
                    net_pips = gross_pips - spread_pips
                    return hold, tp2, "TP2", net_pips, net_pips / risk_pips
            else:  # PARTIAL_BE
                if not tp1_hit and bar.low <= tp1:
                    tp1_hit = True
                    current_sl = entry
                    if bar.low <= tp2:
                        gross_pips = 0.5 * ((entry - tp1) / pip_size) + 0.5 * ((entry - tp2) / pip_size)
                        net_pips = gross_pips - spread_pips
                        return hold, tp2, "TP2", net_pips, net_pips / risk_pips
                elif tp1_hit and bar.low <= tp2:
                    gross_pips = 0.5 * ((entry - tp1) / pip_size) + 0.5 * ((entry - tp2) / pip_size)
                    net_pips = gross_pips - spread_pips
                    return hold, tp2, "TP2", net_pips, net_pips / risk_pips

    # Max hold expired -> close at last bar's close
    last_bar = future_candles[limit - 1]
    if direction == "BUY":
        rem_pips = (last_bar.close - entry) / pip_size
        if tp1_hit and exit_mode == "PARTIAL_BE":
            gross_pips = 0.5 * ((tp1 - entry) / pip_size) + 0.5 * rem_pips
        else:
            gross_pips = rem_pips
    else:
        rem_pips = (entry - last_bar.close) / pip_size
        if tp1_hit and exit_mode == "PARTIAL_BE":
            gross_pips = 0.5 * ((entry - tp1) / pip_size) + 0.5 * rem_pips
        else:
            gross_pips = rem_pips

    net_pips = gross_pips - spread_pips
    outcome: Literal["EXPIRED_PROFIT", "EXPIRED_LOSS"] = (
        "EXPIRED_PROFIT" if net_pips >= 0 else "EXPIRED_LOSS"
    )
    return limit, last_bar.close, outcome, net_pips, net_pips / risk_pips


def run_walk_forward_backtest(
    *,
    spec: InstrumentSpec,
    style: TradingStyleConfig,
    candles: List[Candle],
    htf_candles: List[Candle],
    data_source: str,
    exit_mode: ExitMode = "PARTIAL_BE",
    account_type: Literal["USD", "USC"] = "USD",
    initial_balance: float = 1000.0,
    risk_percent: float = 1.0,
    include_spread: bool = True,
    spread_pips_override: Optional[float] = None,
    intermarket_series: Optional[Dict[str, List[Candle]]] = None,
    enable_quality_guards: bool = True,
    avoid_low_liquidity_session: bool = False,
    max_hold_bars: int = 48,
    warmup_bars: int = 60,
    window_size: int = 220,
) -> BacktestResult:
    """
    Execute zero-look-ahead walk-forward backtest of Signal Engine on historical OHLCV data.
    """
    if len(candles) < warmup_bars + 5:
        raise ValueError(
            f"Data historis terlalu pendek ({len(candles)} bar) untuk walk-forward backtest."
        )

    if spread_pips_override is not None:
        spread_pips = max(0.0, spread_pips_override)
    else:
        spread_pips = spec.default_spread_pips if include_spread else 0.0
    balance = initial_balance
    peak_balance = initial_balance
    max_dd_usd = 0.0
    max_dd_pct = 0.0

    trades: List[BacktestTrade] = []
    equity_curve: List[EquityPoint] = [
        EquityPoint(time=candles[warmup_bars].time, balance=round(balance, 2), trade_no=0)
    ]

    signals_buy = 0
    signals_sell = 0
    signals_wait = 0
    bars_evaluated = 0
    consecutive_losses = 0
    max_consecutive_losses = 0

    htf_ptr = 0
    htf_len = len(htf_candles)
    im_ptrs: Dict[str, int] = {sym: 0 for sym in (intermarket_series or {})}

    i = warmup_bars
    last_eval_idx = len(candles) - 2

    while i <= last_eval_idx:
        curr_bar = candles[i]
        # Advance HTF pointer strictly to completed/current HTF bars with time <= curr_bar.time
        while htf_ptr < htf_len and htf_candles[htf_ptr].time <= curr_bar.time:
            htf_ptr += 1

        ltf_slice = candles[max(0, i - window_size + 1) : i + 1]
        htf_slice = htf_candles[max(0, htf_ptr - 120) : htf_ptr]
        if len(htf_slice) < 25:
            htf_slice = ltf_slice

        im_slices: Optional[Dict[str, List[Candle]]] = None
        if intermarket_series:
            im_slices = {}
            for sym, series in intermarket_series.items():
                ptr = im_ptrs[sym]
                s_len = len(series)
                while ptr < s_len and series[ptr].time <= curr_bar.time:
                    ptr += 1
                im_ptrs[sym] = ptr
                if ptr >= 22:
                    im_slices[sym] = series[max(0, ptr - 60) : ptr]

        sig = generate_signal(
            spec=spec,
            style=style,
            candles=ltf_slice,
            htf_candles=htf_slice,
            data_source=data_source,
            is_daily=False,
            intermarket_candles=im_slices,
            enable_quality_guards=enable_quality_guards,
            avoid_low_liquidity_session=avoid_low_liquidity_session,
        )
        bars_evaluated += 1

        if sig.direction == "WAIT" or sig.entry is None or sig.stop_loss is None or sig.take_profit_1 is None or sig.take_profit_2 is None:
            signals_wait += 1
            i += 1
            continue

        if sig.direction == "BUY":
            signals_buy += 1
        else:
            signals_sell += 1

        future_slice = candles[i + 1 :]
        if not future_slice:
            break

        hold_bars, exit_price, outcome, net_pips, r_mult = _simulate_single_trade(
            direction=sig.direction,
            entry=sig.entry,
            sl=sig.stop_loss,
            tp1=sig.take_profit_1,
            tp2=sig.take_profit_2,
            future_candles=future_slice,
            exit_mode=exit_mode,
            pip_size=spec.pip_size,
            spread_pips=spread_pips,
            max_hold_bars=max_hold_bars,
        )

        risk_usd = balance * (risk_percent / 100.0)
        pnl_usd = risk_usd * r_mult
        balance = max(0.0, balance + pnl_usd)

        if balance > peak_balance:
            peak_balance = balance
        dd_usd = peak_balance - balance
        dd_pct = (dd_usd / peak_balance) * 100.0 if peak_balance > 0 else 0.0
        if dd_usd > max_dd_usd:
            max_dd_usd = dd_usd
        if dd_pct > max_dd_pct:
            max_dd_pct = dd_pct

        if pnl_usd < 0:
            consecutive_losses += 1
            max_consecutive_losses = max(max_consecutive_losses, consecutive_losses)
        else:
            consecutive_losses = 0

        exit_bar_idx = min(i + hold_bars, len(candles) - 1)
        exit_bar = candles[exit_bar_idx]
        trade_no = len(trades) + 1

        trades.append(
            BacktestTrade(
                trade_no=trade_no,
                direction=sig.direction,
                entry_time=curr_bar.time,
                entry_time_wib=_ts_to_wib(curr_bar.time),
                exit_time=exit_bar.time,
                exit_time_wib=_ts_to_wib(exit_bar.time),
                entry_price=round(sig.entry, spec.decimals),
                stop_loss=round(sig.stop_loss, spec.decimals),
                take_profit_1=round(sig.take_profit_1, spec.decimals),
                take_profit_2=round(sig.take_profit_2, spec.decimals),
                exit_price=round(exit_price, spec.decimals),
                confidence=sig.confidence,
                outcome=outcome,
                hold_bars=hold_bars,
                spread_pips=round(spread_pips, 2),
                net_pips=round(net_pips, 1),
                r_multiple=round(r_mult, 2),
                pnl_usd=round(pnl_usd, 2),
                balance_after=round(balance, 2),
            )
        )

        equity_curve.append(
            EquityPoint(time=exit_bar.time, balance=round(balance, 2), trade_no=trade_no)
        )

        # Single active position per instrument: advance to bar after exit
        i = exit_bar_idx + 1

    total_trades = len(trades)
    wins = [t for t in trades if t.pnl_usd > 0]
    losses = [t for t in trades if t.pnl_usd <= 0]

    gross_profit = sum(t.pnl_usd for t in wins)
    gross_loss = abs(sum(t.pnl_usd for t in losses))
    profit_factor: Optional[float]
    if gross_loss > 0:
        profit_factor = round(gross_profit / gross_loss, 2)
    elif gross_profit > 0:
        profit_factor = 99.0
    else:
        profit_factor = None

    win_rate = round((len(wins) / total_trades) * 100.0, 1) if total_trades > 0 else 0.0
    expectancy_r = (
        round(sum(t.r_multiple for t in trades) / total_trades, 3) if total_trades > 0 else 0.0
    )
    expectancy_usd = (
        round(sum(t.pnl_usd for t in trades) / total_trades, 2) if total_trades > 0 else 0.0
    )
    avg_win_r = round(sum(t.r_multiple for t in wins) / len(wins), 2) if wins else 0.0
    avg_loss_r = round(sum(t.r_multiple for t in losses) / len(losses), 2) if losses else 0.0
    avg_hold = round(sum(t.hold_bars for t in trades) / total_trades, 1) if total_trades > 0 else 0.0

    net_profit_usd = round(balance - initial_balance, 2)
    net_profit_pct = round((net_profit_usd / initial_balance) * 100.0, 2) if initial_balance > 0 else 0.0
    wait_pct = round((signals_wait / max(bars_evaluated, 1)) * 100.0, 1)

    # Confidence bucket audit (55-69% vs >=70%)
    def _bucket(label: str, subset: List[BacktestTrade]) -> ConfidenceBucket:
        n = len(subset)
        w = sum(1 for t in subset if t.pnl_usd > 0)
        return ConfidenceBucket(
            label=label,
            trades=n,
            wins=w,
            win_rate=round((w / n) * 100.0, 1) if n > 0 else 0.0,
            avg_r=round(sum(t.r_multiple for t in subset) / n, 2) if n > 0 else 0.0,
            net_profit_usd=round(sum(t.pnl_usd for t in subset), 2),
        )

    confidence_buckets = [
        _bucket("Keyakinan 55%–69% (Moderat)", [t for t in trades if t.confidence < 70]),
        _bucket("Keyakinan 70%+ (Tinggi)", [t for t in trades if t.confidence >= 70]),
    ]

    def _subset_pf(subset: List[BacktestTrade]) -> Optional[float]:
        gp = sum(t.pnl_usd for t in subset if t.pnl_usd > 0)
        gl = abs(sum(t.pnl_usd for t in subset if t.pnl_usd <= 0))
        if gl > 0:
            return round(gp / gl, 2)
        if gp > 0:
            return 99.0
        return None

    session_buckets: List[SessionBucket] = []
    for s_name, s_hours in WIB_SESSION_DEFS:
        sub = [t for t in trades if classify_wib_session(t.entry_time)[0] == s_name]
        n = len(sub)
        w = sum(1 for t in sub if t.pnl_usd > 0)
        session_buckets.append(
            SessionBucket(
                session_name=s_name,
                hours_wib=s_hours,
                trades=n,
                wins=w,
                win_rate=round((w / n) * 100.0, 1) if n > 0 else 0.0,
                profit_factor=_subset_pf(sub),
                avg_r=round(sum(t.r_multiple for t in sub) / n, 2) if n > 0 else 0.0,
                net_profit_usd=round(sum(t.pnl_usd for t in sub), 2),
            )
        )

    direction_buckets: List[DirectionBucket] = []
    for d_label in ("BUY", "SELL"):
        sub = [t for t in trades if t.direction == d_label]
        n = len(sub)
        w = sum(1 for t in sub if t.pnl_usd > 0)
        direction_buckets.append(
            DirectionBucket(
                direction=d_label,  # type: ignore[arg-type]
                trades=n,
                wins=w,
                win_rate=round((w / n) * 100.0, 1) if n > 0 else 0.0,
                profit_factor=_subset_pf(sub),
                avg_r=round(sum(t.r_multiple for t in sub) / n, 2) if n > 0 else 0.0,
                net_profit_usd=round(sum(t.pnl_usd for t in sub), 2),
            )
        )

    metrics = BacktestMetrics(
        total_bars_tested=bars_evaluated,
        signals_buy=signals_buy,
        signals_sell=signals_sell,
        signals_wait=signals_wait,
        wait_percent=wait_pct,
        total_trades=total_trades,
        winning_trades=len(wins),
        losing_trades=len(losses),
        win_rate=win_rate,
        profit_factor=profit_factor,
        expectancy_r=expectancy_r,
        expectancy_usd=expectancy_usd,
        initial_balance=round(initial_balance, 2),
        final_balance=round(balance, 2),
        net_profit_usd=net_profit_usd,
        net_profit_percent=net_profit_pct,
        max_drawdown_usd=round(max_dd_usd, 2),
        max_drawdown_percent=round(max_dd_pct, 2),
        max_consecutive_losses=max_consecutive_losses,
        avg_win_r=avg_win_r,
        avg_loss_r=avg_loss_r,
        avg_hold_bars=avg_hold,
    )

    _, generated_wib = format_timestamps()

    return BacktestResult(
        instrument=spec.id,
        display_name=spec.display_name,
        account_type=account_type,
        style=style.id,
        timeframe=style.timeframe_label,
        htf_timeframe=style.htf_label,
        exit_mode=exit_mode,
        spread_pips_used=round(spread_pips, 2),
        decimals=spec.decimals,
        data_source=data_source,
        period_start_wib=_ts_to_wib(candles[warmup_bars].time),
        period_end_wib=_ts_to_wib(candles[-1].time),
        generated_at_wib=generated_wib,
        metrics=metrics,
        confidence_buckets=confidence_buckets,
        session_buckets=session_buckets,
        direction_buckets=direction_buckets,
        equity_curve=equity_curve,
        trades=trades,
    )
