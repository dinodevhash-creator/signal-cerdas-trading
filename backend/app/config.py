from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List


@dataclass(frozen=True)
class InstrumentSpec:
    id: str
    display_name: str
    category: str  # "Komoditas" | "Forex" | "Crypto"
    yahoo_symbol: str
    pip_size: float
    decimals: int
    contract_size: float
    quote_type: str  # "GOLD" | "USD_QUOTE" | "USD_BASE" | "CRYPTO"
    description: str
    default_spread_pips: float = 1.5
    data_note: str = ""


INSTRUMENTS: Dict[str, InstrumentSpec] = {
    "XAU/USD": InstrumentSpec(
        id="XAU/USD",
        display_name="XAU/USD (Emas)",
        category="Komoditas",
        yahoo_symbol="GC=F",
        pip_size=0.10,
        decimals=2,
        contract_size=100.0,
        quote_type="GOLD",
        description="Emas vs Dolar AS",
        default_spread_pips=2.5,
        data_note="Menggunakan proxy Gold Futures (GC=F) real-time; harga spot broker bisa berbeda tipis.",
    ),
    "EUR/USD": InstrumentSpec(
        id="EUR/USD",
        display_name="EUR/USD",
        category="Forex",
        yahoo_symbol="EURUSD=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_QUOTE",
        description="Euro vs Dolar AS",
        default_spread_pips=1.0,
    ),
    "GBP/USD": InstrumentSpec(
        id="GBP/USD",
        display_name="GBP/USD",
        category="Forex",
        yahoo_symbol="GBPUSD=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_QUOTE",
        description="Poundsterling vs Dolar AS",
        default_spread_pips=1.5,
    ),
    "USD/JPY": InstrumentSpec(
        id="USD/JPY",
        display_name="USD/JPY",
        category="Forex",
        yahoo_symbol="USDJPY=X",
        pip_size=0.01,
        decimals=3,
        contract_size=100_000.0,
        quote_type="USD_BASE",
        description="Dolar AS vs Yen Jepang",
        default_spread_pips=1.2,
    ),
    "AUD/USD": InstrumentSpec(
        id="AUD/USD",
        display_name="AUD/USD",
        category="Forex",
        yahoo_symbol="AUDUSD=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_QUOTE",
        description="Dolar Australia vs Dolar AS",
        default_spread_pips=1.5,
    ),
    "NZD/USD": InstrumentSpec(
        id="NZD/USD",
        display_name="NZD/USD",
        category="Forex",
        yahoo_symbol="NZDUSD=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_QUOTE",
        description="Dolar Selandia Baru vs Dolar AS",
        default_spread_pips=1.5,
    ),
    "USD/CHF": InstrumentSpec(
        id="USD/CHF",
        display_name="USD/CHF",
        category="Forex",
        yahoo_symbol="USDCHF=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_BASE",
        description="Dolar AS vs Franc Swiss",
        default_spread_pips=1.5,
    ),
    "USD/CAD": InstrumentSpec(
        id="USD/CAD",
        display_name="USD/CAD",
        category="Forex",
        yahoo_symbol="USDCAD=X",
        pip_size=0.0001,
        decimals=5,
        contract_size=100_000.0,
        quote_type="USD_BASE",
        description="Dolar AS vs Dolar Kanada",
        default_spread_pips=1.5,
    ),
    "XAG/USD": InstrumentSpec(
        id="XAG/USD",
        display_name="XAG/USD (Perak)",
        category="Komoditas",
        yahoo_symbol="SI=F",
        pip_size=0.01,
        decimals=3,
        contract_size=5000.0,
        quote_type="GOLD",
        description="Perak vs Dolar AS",
        default_spread_pips=3.0,
        data_note="Menggunakan proxy Silver Futures (SI=F) real-time; harga spot broker bisa berbeda tipis.",
    ),
    "BTC/USD": InstrumentSpec(
        id="BTC/USD",
        display_name="BTC/USD (Bitcoin)",
        category="Crypto",
        yahoo_symbol="BTC-USD",
        pip_size=1.0,
        decimals=2,
        contract_size=1.0,
        quote_type="CRYPTO",
        description="Bitcoin vs Dolar AS",
        default_spread_pips=20.0,
    ),
    "ETH/USD": InstrumentSpec(
        id="ETH/USD",
        display_name="ETH/USD (Ethereum)",
        category="Crypto",
        yahoo_symbol="ETH-USD",
        pip_size=0.10,
        decimals=2,
        contract_size=1.0,
        quote_type="CRYPTO",
        description="Ethereum vs Dolar AS",
        default_spread_pips=2.0,
    ),
}

# Macro & correlated reference feeds used by Intermarket Confirmation Filter
INTERMARKET_FEEDS: Dict[str, Dict[str, str]] = {
    "DXY": {"yahoo_symbol": "DX-Y.NYB", "label": "Indeks Dolar AS (DXY)"},
    "US10Y": {"yahoo_symbol": "^TNX", "label": "Yield Obligasi AS 10Y"},
    "XAG/USD": {"yahoo_symbol": "SI=F", "label": "Perak (XAG/USD)"},
    "XAU/USD": {"yahoo_symbol": "GC=F", "label": "Emas (XAU/USD)"},
    "ETH/USD": {"yahoo_symbol": "ETH-USD", "label": "Ethereum (ETH/USD)"},
    "BTC/USD": {"yahoo_symbol": "BTC-USD", "label": "Bitcoin (BTC/USD)"},
}

DAILY_SIGNAL_INSTRUMENTS: List[str] = [
    "XAU/USD",
    "EUR/USD",
    "GBP/USD",
    "USD/JPY",
    "BTC/USD",
]


@dataclass(frozen=True)
class TradingStyleConfig:
    id: str
    label: str
    timeframe_label: str
    yahoo_interval: str
    yahoo_range: str
    htf_label: str
    htf_interval: str
    htf_range: str
    cache_ttl_seconds: int
    description: str
    backtest_range: str = "3mo"
    backtest_htf_range: str = "1y"
    intermarket_interval: str = "1h"
    intermarket_range: str = "1mo"
    backtest_intermarket_range: str = "3mo"
    is_intraday_session_sensitive: bool = True
    is_ultra_short: bool = False


CANONICAL_STYLE_IDS: List[str] = ["m1", "m5", "m15", "m30", "h1", "h4", "d1", "w1"]

_CANONICAL_STYLES: Dict[str, TradingStyleConfig] = {
    "m1": TradingStyleConfig(
        id="m1",
        label="Ultra Scalp",
        timeframe_label="M1",
        yahoo_interval="1m",
        yahoo_range="1d",
        htf_label="M15",
        htf_interval="15m",
        htf_range="5d",
        cache_ttl_seconds=30,
        description="Scalping mikro 1 menit dengan konfirmasi tren M15.",
        backtest_range="5d",
        backtest_htf_range="1mo",
        intermarket_interval="15m",
        intermarket_range="5d",
        backtest_intermarket_range="1mo",
        is_intraday_session_sensitive=True,
        is_ultra_short=True,
    ),
    "m5": TradingStyleConfig(
        id="m5",
        label="Scalp Cepat",
        timeframe_label="M5",
        yahoo_interval="5m",
        yahoo_range="5d",
        htf_label="H1",
        htf_interval="1h",
        htf_range="1mo",
        cache_ttl_seconds=45,
        description="Scalping cepat 5 menit dengan filter arah H1.",
        backtest_range="1mo",
        backtest_htf_range="3mo",
        intermarket_interval="15m",
        intermarket_range="5d",
        backtest_intermarket_range="1mo",
        is_intraday_session_sensitive=True,
        is_ultra_short=True,
    ),
    "m15": TradingStyleConfig(
        id="m15",
        label="Scalping",
        timeframe_label="M15",
        yahoo_interval="15m",
        yahoo_range="5d",
        htf_label="H1",
        htf_interval="1h",
        htf_range="1mo",
        cache_ttl_seconds=60,
        description="Pergerakan cepat M15 dengan filter tren H1.",
        backtest_range="1mo",
        backtest_htf_range="3mo",
        intermarket_interval="15m",
        intermarket_range="5d",
        backtest_intermarket_range="1mo",
        is_intraday_session_sensitive=True,
        is_ultra_short=False,
    ),
    "m30": TradingStyleConfig(
        id="m30",
        label="Intraday Cepat",
        timeframe_label="M30",
        yahoo_interval="30m",
        yahoo_range="1mo",
        htf_label="H4",
        htf_interval="4h",
        htf_range="3mo",
        cache_ttl_seconds=90,
        description="Setup intraday 30 menit dengan konfirmasi struktur H4.",
        backtest_range="60d",
        backtest_htf_range="6mo",
        intermarket_interval="30m",
        intermarket_range="1mo",
        backtest_intermarket_range="60d",
        is_intraday_session_sensitive=True,
        is_ultra_short=False,
    ),
    "h1": TradingStyleConfig(
        id="h1",
        label="Intraday",
        timeframe_label="H1",
        yahoo_interval="1h",
        yahoo_range="1mo",
        htf_label="D1",
        htf_interval="1d",
        htf_range="1y",
        cache_ttl_seconds=120,
        description="Setup harian H1 dengan konfirmasi arah D1.",
        backtest_range="3mo",
        backtest_htf_range="1y",
        intermarket_interval="1h",
        intermarket_range="1mo",
        backtest_intermarket_range="3mo",
        is_intraday_session_sensitive=True,
        is_ultra_short=False,
    ),
    "h4": TradingStyleConfig(
        id="h4",
        label="Swing Pendek",
        timeframe_label="H4",
        yahoo_interval="4h",
        yahoo_range="3mo",
        htf_label="D1",
        htf_interval="1d",
        htf_range="1y",
        cache_ttl_seconds=180,
        description="Struktur 4-jam (H4) dengan konfirmasi tren harian D1.",
        backtest_range="1y",
        backtest_htf_range="2y",
        intermarket_interval="4h",
        intermarket_range="3mo",
        backtest_intermarket_range="1y",
        is_intraday_session_sensitive=False,
        is_ultra_short=False,
    ),
    "d1": TradingStyleConfig(
        id="d1",
        label="Swing",
        timeframe_label="D1",
        yahoo_interval="1d",
        yahoo_range="1y",
        htf_label="W1",
        htf_interval="1wk",
        htf_range="2y",
        cache_ttl_seconds=300,
        description="Posisi multi-hari D1 dengan struktur mingguan W1.",
        backtest_range="2y",
        backtest_htf_range="5y",
        intermarket_interval="1d",
        intermarket_range="1y",
        backtest_intermarket_range="2y",
        is_intraday_session_sensitive=False,
        is_ultra_short=False,
    ),
    "w1": TradingStyleConfig(
        id="w1",
        label="Makro / Mingguan",
        timeframe_label="W1",
        yahoo_interval="1wk",
        yahoo_range="5y",
        htf_label="W1",
        htf_interval="1wk",
        htf_range="5y",
        cache_ttl_seconds=600,
        description="Analisa tren besar mingguan (W1) untuk posisi jangka menengah.",
        backtest_range="10y",
        backtest_htf_range="10y",
        intermarket_interval="1wk",
        intermarket_range="5y",
        backtest_intermarket_range="10y",
        is_intraday_session_sensitive=False,
        is_ultra_short=False,
    ),
}

STYLE_ALIASES: Dict[str, str] = {
    "scalping": "m15",
    "intraday": "h1",
    "swing": "d1",
    "w": "w1",
}

TRADING_STYLES: Dict[str, TradingStyleConfig] = {
    **_CANONICAL_STYLES,
    "scalping": _CANONICAL_STYLES["m15"],
    "intraday": _CANONICAL_STYLES["h1"],
    "swing": _CANONICAL_STYLES["d1"],
    "w": _CANONICAL_STYLES["w1"],
}


def resolve_style(style_id: str) -> TradingStyleConfig | None:
    key = style_id.strip().lower()
    canonical = STYLE_ALIASES.get(key, key)
    return _CANONICAL_STYLES.get(canonical)


import os
from pathlib import Path

HISTORY_RETENTION_DAYS = 30
DEFAULT_DB_PATH = os.environ.get(
    "TRADING_DB_PATH",
    str(Path(__file__).resolve().parents[1] / "trading_signals.db"),
)
