from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class Candle(BaseModel):
    time: int  # Unix timestamp in seconds
    open: float
    high: float
    low: float
    close: float
    volume: float = 0.0


class IndicatorSnapshot(BaseModel):
    ema20: float
    ema50: float
    ema200: Optional[float] = None
    rsi14: float
    rsi14_prev: float
    macd: float
    macd_signal: float
    macd_hist: float
    atr14: float
    htf_trend: Literal["BULLISH", "BEARISH", "NEUTRAL"]


class StructureSnapshot(BaseModel):
    nearest_support: Optional[float] = None
    nearest_resistance: Optional[float] = None
    support_levels: List[float] = Field(default_factory=list)
    resistance_levels: List[float] = Field(default_factory=list)
    candle_pattern: str = "Tidak ada pola reversal spesifik"
    market_structure: Literal["UPTREND", "DOWNTREND", "RANGING"] = "RANGING"


class ConfluenceItem(BaseModel):
    factor: str
    status: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    weight: int
    detail: str


class IntermarketSignalItem(BaseModel):
    symbol: str
    label: str
    correlation: Literal["POSITIVE", "NEGATIVE"]
    asset_bias: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    implied_target_bias: Literal["BULLISH", "BEARISH", "NEUTRAL"]
    change_pct: float
    alignment: Literal["SUPPORTING", "CONFLICTING", "NEUTRAL"]
    detail: str


class SignalExplanation(BaseModel):
    headline: str
    summary: str
    reasons: List[str]
    invalidation: str
    checklist: List[str]


class SignalAnalysis(BaseModel):
    id: Optional[int] = None
    instrument: str
    display_name: str
    category: str
    style: str
    timeframe: str
    htf_timeframe: str
    direction: Literal["BUY", "SELL", "WAIT"]
    current_price: float
    entry: Optional[float] = None
    stop_loss: Optional[float] = None
    take_profit_1: Optional[float] = None
    take_profit_2: Optional[float] = None
    sl_pips: Optional[float] = None
    tp1_pips: Optional[float] = None
    tp2_pips: Optional[float] = None
    risk_reward_1: Optional[float] = None
    risk_reward_2: Optional[float] = None
    confidence: int = Field(ge=0, le=100)
    decimals: int
    pip_size: float
    data_source: str
    data_note: str = ""
    session_warning: str = ""
    fetched_at_utc: str
    fetched_at_wib: str
    indicators: IndicatorSnapshot
    structure: StructureSnapshot
    confluence: List[ConfluenceItem]
    intermarket: List[IntermarketSignalItem] = Field(default_factory=list)
    explanation: SignalExplanation
    candles: List[Candle] = Field(default_factory=list)
    ema20_series: List[dict] = Field(default_factory=list)
    ema50_series: List[dict] = Field(default_factory=list)
    is_daily: bool = False


TimeframeStyle = Literal[
    "m1",
    "m5",
    "m15",
    "m30",
    "h1",
    "h4",
    "d1",
    "w1",
    "scalping",
    "intraday",
    "swing",
    "w",
]


class AnalyzeRequest(BaseModel):
    instrument: str = Field(..., examples=["XAU/USD"])
    style: TimeframeStyle = "h1"
    force_refresh: bool = False


class HistoryItem(BaseModel):
    id: int
    instrument: str
    display_name: str
    category: str
    style: str
    timeframe: str
    direction: Literal["BUY", "SELL", "WAIT"]
    current_price: float
    entry: Optional[float] = None
    stop_loss: Optional[float] = None
    take_profit_1: Optional[float] = None
    take_profit_2: Optional[float] = None
    sl_pips: Optional[float] = None
    risk_reward_2: Optional[float] = None
    confidence: int
    decimals: int
    pip_size: float
    headline: str
    fetched_at_wib: str
    created_at_utc: str
    is_daily: bool = False


class SignalStatusCheck(BaseModel):
    history_id: int
    instrument: str
    direction: Literal["BUY", "SELL", "WAIT"]
    entry: Optional[float]
    stop_loss: Optional[float]
    take_profit_1: Optional[float]
    take_profit_2: Optional[float]
    live_price: float
    pips_diff: Optional[float]
    status: Literal["HIT_TP2", "HIT_TP1", "HIT_SL", "RUNNING_PROFIT", "RUNNING_LOSS", "WAIT_SIGNAL"]
    status_label: str
    checked_at_wib: str


AccountType = Literal["USD", "USC"]


class CalculatorRequest(BaseModel):
    instrument: str = "XAU/USD"
    account_type: AccountType = "USD"
    balance_usd: float = Field(gt=0, default=1000.0)
    risk_percent: float = Field(gt=0, le=50, default=1.0)
    stop_loss_distance: float = Field(gt=0, default=50.0)
    distance_unit: Literal["pip", "point"] = "pip"
    take_profit_distance: Optional[float] = Field(default=100.0, gt=0)
    leverage: int = Field(default=100, ge=1, le=2000)
    current_price: Optional[float] = Field(default=None, gt=0)
    usd_to_idr: Optional[float] = Field(default=16000.0, gt=0)


class CalculatorResult(BaseModel):
    instrument: str
    display_name: str
    account_type: AccountType = "USD"
    currency_unit: str = "USD"
    lot_unit_label: str = "lot"
    current_price: float
    price_source: str
    balance_account: float
    balance_usd: float
    risk_percent: float
    stop_loss_pips: float
    take_profit_pips: Optional[float]
    raw_lot_size: float
    recommended_lot_size: float
    standard_lot_equivalent: float
    pip_value_per_lot_account: float
    pip_value_for_position_account: float
    pip_value_per_standard_lot: float
    pip_value_for_position: float
    desired_risk_account: float
    actual_risk_account: float
    potential_profit_account: Optional[float]
    required_margin_account: float
    desired_risk_usd: float
    actual_risk_usd: float
    actual_risk_percent: float
    potential_profit_usd: Optional[float]
    risk_reward_ratio: Optional[float]
    required_margin_usd: float
    margin_percent_of_balance: float
    actual_risk_idr: Optional[float]
    potential_profit_idr: Optional[float]
    risk_level: Literal["SAFE", "MODERATE", "HIGH"]
    risk_warning: str
    contract_assumption: str


class InstrumentResponse(BaseModel):
    id: str
    display_name: str
    category: str
    pip_size: float
    decimals: int
    contract_size: float
    description: str
    data_note: str


class BacktestRequest(BaseModel):
    instrument: str = Field(default="XAU/USD")
    style: TimeframeStyle = "h1"
    exit_mode: Literal["PARTIAL_BE", "TP1_CONSERVATIVE", "TP2_FULL"] = "PARTIAL_BE"
    account_type: AccountType = "USD"
    initial_balance: float = Field(default=1000.0, gt=0)
    risk_percent: float = Field(default=1.0, gt=0, le=10.0)
    include_spread: bool = True
    use_intermarket_filter: bool = True
    avoid_low_liquidity_session: bool = False
    max_hold_bars: int = Field(default=48, ge=5, le=200)


class BacktestTrade(BaseModel):
    trade_no: int
    direction: Literal["BUY", "SELL"]
    entry_time: int
    entry_time_wib: str
    exit_time: int
    exit_time_wib: str
    entry_price: float
    stop_loss: float
    take_profit_1: float
    take_profit_2: float
    exit_price: float
    confidence: int
    outcome: Literal["TP2", "TP1", "TP1_BE", "SL", "EXPIRED_PROFIT", "EXPIRED_LOSS"]
    hold_bars: int
    spread_pips: float
    net_pips: float
    r_multiple: float
    pnl_usd: float
    balance_after: float


class EquityPoint(BaseModel):
    time: int
    balance: float
    trade_no: int


class ConfidenceBucket(BaseModel):
    label: str
    trades: int
    wins: int
    win_rate: float
    avg_r: float
    net_profit_usd: float


class SessionBucket(BaseModel):
    session_name: str
    hours_wib: str
    trades: int
    wins: int
    win_rate: float
    profit_factor: Optional[float]
    avg_r: float
    net_profit_usd: float


class DirectionBucket(BaseModel):
    direction: Literal["BUY", "SELL"]
    trades: int
    wins: int
    win_rate: float
    profit_factor: Optional[float]
    avg_r: float
    net_profit_usd: float


class BacktestMetrics(BaseModel):
    total_bars_tested: int
    signals_buy: int
    signals_sell: int
    signals_wait: int
    wait_percent: float
    total_trades: int
    winning_trades: int
    losing_trades: int
    win_rate: float
    profit_factor: Optional[float]
    expectancy_r: float
    expectancy_usd: float
    initial_balance: float
    final_balance: float
    net_profit_usd: float
    net_profit_percent: float
    max_drawdown_usd: float
    max_drawdown_percent: float
    max_consecutive_losses: int
    avg_win_r: float
    avg_loss_r: float
    avg_hold_bars: float


class BacktestResult(BaseModel):
    instrument: str
    display_name: str
    account_type: AccountType = "USD"
    style: str
    timeframe: str
    htf_timeframe: str
    exit_mode: str
    spread_pips_used: float
    decimals: int
    data_source: str
    period_start_wib: str
    period_end_wib: str
    generated_at_wib: str
    metrics: BacktestMetrics
    confidence_buckets: List[ConfidenceBucket]
    session_buckets: List[SessionBucket] = Field(default_factory=list)
    direction_buckets: List[DirectionBucket] = Field(default_factory=list)
    equity_curve: List[EquityPoint]
    trades: List[BacktestTrade]


class BenchmarkSummaryItem(BaseModel):
    instrument: str
    display_name: str
    style: str
    timeframe: str
    period_start_wib: str
    period_end_wib: str
    total_trades: int
    win_rate: float
    profit_factor: Optional[float]
    expectancy_r: float
    net_profit_usd: float
    net_profit_percent: float
    max_drawdown_percent: float
    max_consecutive_losses: int
    spread_pips_used: float


class GoldMatrixRow(BaseModel):
    style: str
    timeframe: str
    exit_mode: str
    period_start_wib: str
    period_end_wib: str
    total_trades: int
    win_rate: float
    profit_factor: Optional[float]
    expectancy_r: float
    net_profit_usd: float
    net_profit_percent: float
    max_drawdown_percent: float
    max_consecutive_losses: int


class SpreadSensitivityItem(BaseModel):
    label: str
    spread_pips: float
    spread_usd_per_oz: float
    total_trades: int
    win_rate: float
    profit_factor: Optional[float]
    expectancy_r: float
    net_profit_usd: float
    net_profit_percent: float
    max_drawdown_percent: float


class GoldDeepBacktestResult(BaseModel):
    instrument: str
    initial_balance: float
    risk_percent: float
    generated_at_wib: str
    matrix: List[GoldMatrixRow]
    spread_sensitivity_intraday: List[SpreadSensitivityItem]
    intraday_sessions: List[SessionBucket]
    scalping_sessions: List[SessionBucket]
    intraday_directions: List[DirectionBucket]
    swing_directions: List[DirectionBucket]
    scalping_directions: List[DirectionBucket]
    intraday_confidence: List[ConfidenceBucket]
    swing_confidence: List[ConfidenceBucket]


