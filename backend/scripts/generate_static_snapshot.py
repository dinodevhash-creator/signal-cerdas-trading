from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

# Allow running directly as `python backend/scripts/generate_static_snapshot.py`
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import CANONICAL_STYLE_IDS, DAILY_SIGNAL_INSTRUMENTS, INSTRUMENTS, TRADING_STYLES
from app.engine.backtester import run_walk_forward_backtest
from app.engine.intermarket import get_correlated_symbols
from app.engine.signal_engine import generate_signal
from app.models import (
    BenchmarkSummaryItem,
    GoldDeepBacktestResult,
    GoldMatrixRow,
    InstrumentResponse,
    SpreadSensitivityItem,
)
from app.services.market_data import (
    fetch_candles,
    fetch_intermarket_candles,
    format_timestamps,
)

OUTPUT_PATH = BACKEND_DIR.parent / "frontend" / "public" / "data" / "signals-snapshot.json"


async def build_snapshot() -> dict:
    instruments_payload = [
        InstrumentResponse(
            id=spec.id,
            display_name=spec.display_name,
            category=spec.category,
            pip_size=spec.pip_size,
            decimals=spec.decimals,
            contract_size=spec.contract_size,
            description=spec.description,
            data_note=spec.data_note,
        ).model_dump()
        for spec in INSTRUMENTS.values()
    ]

    signals_map: dict[str, dict[str, dict]] = {}
    daily_signals: list[dict] = []
    latest_prices: dict[str, float] = {}

    for inst_id, spec in INSTRUMENTS.items():
        signals_map[inst_id] = {}
        corr_symbols = get_correlated_symbols(inst_id)

        for style_id in CANONICAL_STYLE_IDS:
            style_cfg = TRADING_STYLES[style_id]
            try:
                candles, source_label = await fetch_candles(
                    instrument_id=inst_id,
                    interval=style_cfg.yahoo_interval,
                    range_str=style_cfg.yahoo_range,
                    ttl_seconds=600,
                )
                if style_cfg.htf_interval == style_cfg.yahoo_interval and style_cfg.htf_range == style_cfg.yahoo_range:
                    htf_candles = candles
                else:
                    htf_candles, _ = await fetch_candles(
                        instrument_id=inst_id,
                        interval=style_cfg.htf_interval,
                        range_str=style_cfg.htf_range,
                        ttl_seconds=600,
                    )
                im_candles = await fetch_intermarket_candles(
                    symbols=corr_symbols,
                    interval=style_cfg.intermarket_interval,
                    range_str=style_cfg.intermarket_range,
                    ttl_seconds=600,
                )
                sig = generate_signal(
                    spec=spec,
                    style=style_cfg,
                    candles=candles,
                    htf_candles=htf_candles,
                    data_source=source_label,
                    is_daily=(style_id == "h1" and inst_id in DAILY_SIGNAL_INSTRUMENTS),
                    intermarket_candles=im_candles,
                    enable_quality_guards=True,
                )
                dumped = sig.model_dump()
                signals_map[inst_id][style_id] = dumped
                latest_prices[inst_id] = sig.current_price
                if style_id == "h1" and inst_id in DAILY_SIGNAL_INSTRUMENTS:
                    daily_signals.append(dumped)
                print(f"[signal] {inst_id:8} {style_id:4} -> {sig.direction:4} ({sig.confidence}%)", flush=True)
            except Exception as exc:
                print(f"[warn] skip signal {inst_id} {style_id}: {exc}", flush=True)

    # Precompute Gold XAU/USD backtests across M1..W1 + Gold Deep Audit for static UI
    gold_spec = INSTRUMENTS["XAU/USD"]
    gold_corr = get_correlated_symbols("XAU/USD")
    gold_styles_data = {}
    backtests_map: dict[str, dict] = {}

    for style_id in CANONICAL_STYLE_IDS:
        style_cfg = TRADING_STYLES[style_id]
        try:
            candles, src = await fetch_candles(
                instrument_id="XAU/USD",
                interval=style_cfg.yahoo_interval,
                range_str=style_cfg.backtest_range,
                ttl_seconds=600,
            )
            if style_cfg.htf_interval == style_cfg.yahoo_interval and style_cfg.backtest_htf_range == style_cfg.backtest_range:
                htf_candles = candles
            else:
                htf_candles, _ = await fetch_candles(
                    instrument_id="XAU/USD",
                    interval=style_cfg.htf_interval,
                    range_str=style_cfg.backtest_htf_range,
                    ttl_seconds=600,
                )
            im_series = await fetch_intermarket_candles(
                symbols=gold_corr,
                interval=style_cfg.intermarket_interval,
                range_str=style_cfg.backtest_intermarket_range,
                ttl_seconds=600,
            )
            gold_styles_data[style_id] = (style_cfg, candles, htf_candles, src, im_series)
        except Exception as exc:
            print(f"[warn] gold backtest data {style_id}: {exc}", flush=True)

    gold_deep_payload = None
    audit_styles = ("m5", "m15", "m30", "h1", "h4", "d1", "w1")
    full_exit_styles = {"m15", "h1", "h4", "d1"}

    # Always include M1 PARTIAL_BE in backtests_map if fetched
    if "m1" in gold_styles_data:
        s_cfg, s_c, s_htf, s_src, s_im = gold_styles_data["m1"]
        bt_m1 = run_walk_forward_backtest(
            spec=gold_spec,
            style=s_cfg,
            candles=s_c,
            htf_candles=s_htf,
            data_source=s_src,
            exit_mode="PARTIAL_BE",
            initial_balance=1000.0,
            risk_percent=1.0,
            include_spread=True,
            intermarket_series=s_im,
            enable_quality_guards=True,
            avoid_low_liquidity_session=True,
            max_hold_bars=48,
        )
        backtests_map["XAU/USD|m1|PARTIAL_BE"] = bt_m1.model_dump()

    if all(s in gold_styles_data for s in audit_styles):
        matrix_rows = []
        baseline_gold = {}
        for style_id in audit_styles:
            style_cfg, candles, htf_candles, src, im_series = gold_styles_data[style_id]
            exits = ("PARTIAL_BE", "TP1_CONSERVATIVE", "TP2_FULL") if style_id in full_exit_styles else ("PARTIAL_BE",)
            for exit_mode in exits:
                bt = run_walk_forward_backtest(
                    spec=gold_spec,
                    style=style_cfg,
                    candles=candles,
                    htf_candles=htf_candles,
                    data_source=src,
                    exit_mode=exit_mode,  # type: ignore[arg-type]
                    initial_balance=1000.0,
                    risk_percent=1.0,
                    include_spread=True,
                    intermarket_series=im_series,
                    enable_quality_guards=True,
                    avoid_low_liquidity_session=style_cfg.is_intraday_session_sensitive,
                    max_hold_bars=48,
                )
                key = f"XAU/USD|{style_id}|{exit_mode}"
                backtests_map[key] = bt.model_dump()
                if exit_mode == "PARTIAL_BE":
                    baseline_gold[style_id] = bt
                matrix_rows.append(
                    GoldMatrixRow(
                        style=style_id,
                        timeframe=style_cfg.timeframe_label,
                        exit_mode=exit_mode,
                        period_start_wib=bt.period_start_wib,
                        period_end_wib=bt.period_end_wib,
                        total_trades=bt.metrics.total_trades,
                        win_rate=bt.metrics.win_rate,
                        profit_factor=bt.metrics.profit_factor,
                        expectancy_r=bt.metrics.expectancy_r,
                        net_profit_usd=bt.metrics.net_profit_usd,
                        net_profit_percent=bt.metrics.net_profit_percent,
                        max_drawdown_percent=bt.metrics.max_drawdown_percent,
                        max_consecutive_losses=bt.metrics.max_consecutive_losses,
                    )
                )

        i_cfg, i_c, i_htf, i_src, i_im = gold_styles_data["h1"]
        spread_items = []
        for label, sp_pips in [
            ("ECN / Raw Spread (Tipis)", 1.5),
            ("Standar Normal (Baseline)", 2.5),
            ("Standar Volatil (Lebar)", 4.0),
        ]:
            sp_bt = run_walk_forward_backtest(
                spec=gold_spec,
                style=i_cfg,
                candles=i_c,
                htf_candles=i_htf,
                data_source=i_src,
                exit_mode="PARTIAL_BE",
                initial_balance=1000.0,
                risk_percent=1.0,
                include_spread=True,
                spread_pips_override=sp_pips,
                intermarket_series=i_im,
                enable_quality_guards=True,
                avoid_low_liquidity_session=True,
                max_hold_bars=48,
            )
            spread_items.append(
                SpreadSensitivityItem(
                    label=label,
                    spread_pips=sp_pips,
                    spread_usd_per_oz=round(sp_pips * gold_spec.pip_size, 2),
                    total_trades=sp_bt.metrics.total_trades,
                    win_rate=sp_bt.metrics.win_rate,
                    profit_factor=sp_bt.metrics.profit_factor,
                    expectancy_r=sp_bt.metrics.expectancy_r,
                    net_profit_usd=sp_bt.metrics.net_profit_usd,
                    net_profit_percent=sp_bt.metrics.net_profit_percent,
                    max_drawdown_percent=sp_bt.metrics.max_drawdown_percent,
                )
            )

        _, gen_wib = format_timestamps()
        gold_deep_payload = GoldDeepBacktestResult(
            instrument="XAU/USD",
            initial_balance=1000.0,
            risk_percent=1.0,
            generated_at_wib=gen_wib,
            matrix=matrix_rows,
            spread_sensitivity_intraday=spread_items,
            intraday_sessions=baseline_gold["h1"].session_buckets,
            scalping_sessions=baseline_gold["m15"].session_buckets,
            intraday_directions=baseline_gold["h1"].direction_buckets,
            swing_directions=baseline_gold["d1"].direction_buckets,
            scalping_directions=baseline_gold["m15"].direction_buckets,
            intraday_confidence=baseline_gold["h1"].confidence_buckets,
            swing_confidence=baseline_gold["d1"].confidence_buckets,
        ).model_dump()
        print(f"[backtest] Gold Deep Audit computed ({len(matrix_rows)} rows across M5..W1)", flush=True)

    # Benchmark 5 major instruments on H1 PARTIAL_BE
    benchmark_intraday: list[dict] = []
    h1_cfg = TRADING_STYLES["h1"]
    for inst_id in DAILY_SIGNAL_INSTRUMENTS:
        key = f"{inst_id}|h1|PARTIAL_BE"
        if key in backtests_map:
            bt_dict = backtests_map[key]
        else:
            spec = INSTRUMENTS[inst_id]
            try:
                candles, src = await fetch_candles(
                    instrument_id=inst_id,
                    interval=h1_cfg.yahoo_interval,
                    range_str=h1_cfg.backtest_range,
                    ttl_seconds=600,
                )
                htf_candles, _ = await fetch_candles(
                    instrument_id=inst_id,
                    interval=h1_cfg.htf_interval,
                    range_str=h1_cfg.backtest_htf_range,
                    ttl_seconds=600,
                )
                im_series = await fetch_intermarket_candles(
                    symbols=get_correlated_symbols(inst_id),
                    interval=h1_cfg.intermarket_interval,
                    range_str=h1_cfg.backtest_intermarket_range,
                    ttl_seconds=600,
                )
                bt = run_walk_forward_backtest(
                    spec=spec,
                    style=h1_cfg,
                    candles=candles,
                    htf_candles=htf_candles,
                    data_source=src,
                    exit_mode="PARTIAL_BE",
                    initial_balance=1000.0,
                    risk_percent=1.0,
                    include_spread=True,
                    intermarket_series=im_series,
                    enable_quality_guards=True,
                    avoid_low_liquidity_session=(spec.category != "Crypto"),
                    max_hold_bars=48,
                )
                bt_dict = bt.model_dump()
                backtests_map[key] = bt_dict
            except Exception as exc:
                print(f"[warn] benchmark {inst_id}: {exc}", flush=True)
                continue

        m = bt_dict["metrics"]
        benchmark_intraday.append(
            BenchmarkSummaryItem(
                instrument=bt_dict["instrument"],
                display_name=bt_dict["display_name"],
                style="h1",
                timeframe=bt_dict["timeframe"],
                period_start_wib=bt_dict["period_start_wib"],
                period_end_wib=bt_dict["period_end_wib"],
                total_trades=m["total_trades"],
                win_rate=m["win_rate"],
                profit_factor=m["profit_factor"],
                expectancy_r=m["expectancy_r"],
                net_profit_usd=m["net_profit_usd"],
                net_profit_percent=m["net_profit_percent"],
                max_drawdown_percent=m["max_drawdown_percent"],
                max_consecutive_losses=m["max_consecutive_losses"],
                spread_pips_used=bt_dict["spread_pips_used"],
            ).model_dump()
        )

    gen_utc, gen_wib = format_timestamps()
    return {
        "generated_at_utc": gen_utc,
        "generated_at_wib": gen_wib,
        "instruments": instruments_payload,
        "latest_prices": latest_prices,
        "daily_signals": daily_signals,
        "signals": signals_map,
        "backtests": backtests_map,
        "benchmark_intraday": benchmark_intraday,
        "gold_deep": gold_deep_payload,
    }


def main() -> None:
    snapshot = asyncio.run(build_snapshot())
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(snapshot, separators=(",", ":")), encoding="utf-8")
    size_kb = OUTPUT_PATH.stat().st_size / 1024
    print(f"Snapshot written to {OUTPUT_PATH} ({size_kb:.1f} KB)", flush=True)


if __name__ == "__main__":
    main()
