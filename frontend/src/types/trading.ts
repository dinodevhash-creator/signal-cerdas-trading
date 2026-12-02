export type SignalDirection = 'BUY' | 'SELL' | 'WAIT';
export type TradingStyle = 'm1' | 'm5' | 'm15' | 'm30' | 'h1' | 'h4' | 'd1' | 'w1';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LinePoint {
  time: number;
  value: number;
}

export interface IndicatorSnapshot {
  ema20: number;
  ema50: number;
  ema200: number | null;
  rsi14: number;
  rsi14_prev: number;
  macd: number;
  macd_signal: number;
  macd_hist: number;
  atr14: number;
  htf_trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

export interface StructureSnapshot {
  nearest_support: number | null;
  nearest_resistance: number | null;
  support_levels: number[];
  resistance_levels: number[];
  candle_pattern: string;
  market_structure: 'UPTREND' | 'DOWNTREND' | 'RANGING';
}

export interface ConfluenceItem {
  factor: string;
  status: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  weight: number;
  detail: string;
}

export interface IntermarketSignalItem {
  symbol: string;
  label: string;
  correlation: 'POSITIVE' | 'NEGATIVE';
  asset_bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  implied_target_bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  change_pct: number;
  alignment: 'SUPPORTING' | 'CONFLICTING' | 'NEUTRAL';
  detail: string;
}

export interface SignalExplanation {
  headline: string;
  summary: string;
  reasons: string[];
  invalidation: string;
  checklist: string[];
}

export interface SignalAnalysis {
  id: number | null;
  instrument: string;
  display_name: string;
  category: string;
  style: TradingStyle;
  timeframe: string;
  htf_timeframe: string;
  direction: SignalDirection;
  current_price: number;
  entry: number | null;
  stop_loss: number | null;
  take_profit_1: number | null;
  take_profit_2: number | null;
  sl_pips: number | null;
  tp1_pips: number | null;
  tp2_pips: number | null;
  risk_reward_1: number | null;
  risk_reward_2: number | null;
  confidence: number;
  decimals: number;
  pip_size: number;
  data_source: string;
  data_note: string;
  session_warning?: string;
  fetched_at_utc: string;
  fetched_at_wib: string;
  indicators: IndicatorSnapshot;
  structure: StructureSnapshot;
  confluence: ConfluenceItem[];
  intermarket?: IntermarketSignalItem[];
  explanation: SignalExplanation;
  candles: Candle[];
  ema20_series: LinePoint[];
  ema50_series: LinePoint[];
  is_daily: boolean;
}

export interface HistoryItem {
  id: number;
  instrument: string;
  display_name: string;
  category: string;
  style: TradingStyle;
  timeframe: string;
  direction: SignalDirection;
  current_price: number;
  entry: number | null;
  stop_loss: number | null;
  take_profit_1: number | null;
  take_profit_2: number | null;
  sl_pips: number | null;
  risk_reward_2: number | null;
  confidence: number;
  decimals: number;
  pip_size: number;
  headline: string;
  fetched_at_wib: string;
  created_at_utc: string;
  is_daily: boolean;
}

export interface SignalStatusCheck {
  history_id: number;
  instrument: string;
  direction: SignalDirection;
  entry: number | null;
  stop_loss: number | null;
  take_profit_1: number | null;
  take_profit_2: number | null;
  live_price: number;
  pips_diff: number | null;
  status: 'HIT_TP2' | 'HIT_TP1' | 'HIT_SL' | 'RUNNING_PROFIT' | 'RUNNING_LOSS' | 'WAIT_SIGNAL';
  status_label: string;
  checked_at_wib: string;
}

export interface InstrumentInfo {
  id: string;
  display_name: string;
  category: string;
  pip_size: number;
  decimals: number;
  contract_size: number;
  description: string;
  data_note: string;
}

export type AccountType = 'USD' | 'USC';

export interface CalculatorRequest {
  instrument: string;
  account_type: AccountType;
  balance_usd: number;
  risk_percent: number;
  stop_loss_distance: number;
  distance_unit: 'pip' | 'point';
  take_profit_distance: number | null;
  leverage: number;
  current_price: number | null;
  usd_to_idr: number | null;
}

export interface CalculatorResult {
  instrument: string;
  display_name: string;
  account_type: AccountType;
  currency_unit: string;
  lot_unit_label: string;
  current_price: number;
  price_source: string;
  balance_account: number;
  balance_usd: number;
  risk_percent: number;
  stop_loss_pips: number;
  take_profit_pips: number | null;
  raw_lot_size: number;
  recommended_lot_size: number;
  standard_lot_equivalent: number;
  pip_value_per_lot_account: number;
  pip_value_for_position_account: number;
  pip_value_per_standard_lot: number;
  pip_value_for_position: number;
  desired_risk_account: number;
  actual_risk_account: number;
  potential_profit_account: number | null;
  required_margin_account: number;
  desired_risk_usd: number;
  actual_risk_usd: number;
  actual_risk_percent: number;
  potential_profit_usd: number | null;
  risk_reward_ratio: number | null;
  required_margin_usd: number;
  margin_percent_of_balance: number;
  actual_risk_idr: number | null;
  potential_profit_idr: number | null;
  risk_level: 'SAFE' | 'MODERATE' | 'HIGH';
  risk_warning: string;
  contract_assumption: string;
}

export interface CalculatorPrefill {
  instrument: string;
  entryPrice: number;
  slPips: number;
  tpPips: number | null;
  direction: SignalDirection;
  timeframe: string;
}

export type BacktestExitMode = 'PARTIAL_BE' | 'TP1_CONSERVATIVE' | 'TP2_FULL';

export interface BacktestRequest {
  instrument: string;
  style: TradingStyle;
  exit_mode: BacktestExitMode;
  account_type?: AccountType;
  initial_balance: number;
  risk_percent: number;
  include_spread: boolean;
  use_intermarket_filter?: boolean;
  avoid_low_liquidity_session?: boolean;
  max_hold_bars?: number;
}

export interface BacktestTrade {
  trade_no: number;
  direction: 'BUY' | 'SELL';
  entry_time: number;
  entry_time_wib: string;
  exit_time: number;
  exit_time_wib: string;
  entry_price: number;
  stop_loss: number;
  take_profit_1: number;
  take_profit_2: number;
  exit_price: number;
  confidence: number;
  outcome: 'TP2' | 'TP1' | 'TP1_BE' | 'SL' | 'EXPIRED_PROFIT' | 'EXPIRED_LOSS';
  hold_bars: number;
  spread_pips: number;
  net_pips: number;
  r_multiple: number;
  pnl_usd: number;
  balance_after: number;
}

export interface EquityPoint {
  time: number;
  balance: number;
  trade_no: number;
}

export interface ConfidenceBucket {
  label: string;
  trades: number;
  wins: number;
  win_rate: number;
  avg_r: number;
  net_profit_usd: number;
}

export interface SessionBucket {
  session_name: string;
  hours_wib: string;
  trades: number;
  wins: number;
  win_rate: number;
  profit_factor: number | null;
  avg_r: number;
  net_profit_usd: number;
}

export interface DirectionBucket {
  direction: 'BUY' | 'SELL';
  trades: number;
  wins: number;
  win_rate: number;
  profit_factor: number | null;
  avg_r: number;
  net_profit_usd: number;
}

export interface BacktestMetrics {
  total_bars_tested: number;
  signals_buy: number;
  signals_sell: number;
  signals_wait: number;
  wait_percent: number;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy_r: number;
  expectancy_usd: number;
  initial_balance: number;
  final_balance: number;
  net_profit_usd: number;
  net_profit_percent: number;
  max_drawdown_usd: number;
  max_drawdown_percent: number;
  max_consecutive_losses: number;
  avg_win_r: number;
  avg_loss_r: number;
  avg_hold_bars: number;
}

export interface BacktestResult {
  instrument: string;
  display_name: string;
  account_type?: AccountType;
  style: TradingStyle;
  timeframe: string;
  htf_timeframe: string;
  exit_mode: BacktestExitMode;
  spread_pips_used: number;
  decimals: number;
  data_source: string;
  period_start_wib: string;
  period_end_wib: string;
  generated_at_wib: string;
  metrics: BacktestMetrics;
  confidence_buckets: ConfidenceBucket[];
  session_buckets: SessionBucket[];
  direction_buckets: DirectionBucket[];
  equity_curve: EquityPoint[];
  trades: BacktestTrade[];
}

export interface BenchmarkSummaryItem {
  instrument: string;
  display_name: string;
  style: TradingStyle;
  timeframe: string;
  period_start_wib: string;
  period_end_wib: string;
  total_trades: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy_r: number;
  net_profit_usd: number;
  net_profit_percent: number;
  max_drawdown_percent: number;
  max_consecutive_losses: number;
  spread_pips_used: number;
}

export interface GoldMatrixRow {
  style: TradingStyle;
  timeframe: string;
  exit_mode: BacktestExitMode;
  period_start_wib: string;
  period_end_wib: string;
  total_trades: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy_r: number;
  net_profit_usd: number;
  net_profit_percent: number;
  max_drawdown_percent: number;
  max_consecutive_losses: int_or_num;
}

type int_or_num = number;

export interface SpreadSensitivityItem {
  label: string;
  spread_pips: number;
  spread_usd_per_oz: number;
  total_trades: number;
  win_rate: number;
  profit_factor: number | null;
  expectancy_r: number;
  net_profit_usd: number;
  net_profit_percent: number;
  max_drawdown_percent: number;
}

export interface GoldDeepBacktestResult {
  instrument: string;
  initial_balance: number;
  risk_percent: number;
  generated_at_wib: string;
  matrix: GoldMatrixRow[];
  spread_sensitivity_intraday: SpreadSensitivityItem[];
  intraday_sessions: SessionBucket[];
  scalping_sessions: SessionBucket[];
  intraday_directions: DirectionBucket[];
  swing_directions: DirectionBucket[];
  scalping_directions: DirectionBucket[];
  intraday_confidence: ConfidenceBucket[];
  swing_confidence: ConfidenceBucket[];
}

