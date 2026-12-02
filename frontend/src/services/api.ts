import type {
  BacktestExitMode,
  BacktestRequest,
  BacktestResult,
  BenchmarkSummaryItem,
  CalculatorRequest,
  CalculatorResult,
  GoldDeepBacktestResult,
  HistoryItem,
  InstrumentInfo,
  SignalAnalysis,
  SignalStatusCheck,
  TradingStyle,
} from '../types/trading';
import { calculateLotClient } from './calculatorClient';

export const IS_STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';

const API_BASE = '';
const LOCAL_HISTORY_KEY = 'signalcerdas_history_v1';

interface StaticSnapshot {
  generated_at_utc: string;
  generated_at_wib: string;
  instruments: InstrumentInfo[];
  latest_prices: Record<string, number>;
  daily_signals: SignalAnalysis[];
  signals: Record<string, Record<string, SignalAnalysis>>;
  backtests: Record<string, BacktestResult>;
  benchmark_intraday: BenchmarkSummaryItem[];
  gold_deep: GoldDeepBacktestResult | null;
}

let snapshotPromise: Promise<StaticSnapshot> | null = null;

async function loadStaticSnapshot(forceRefresh = false): Promise<StaticSnapshot> {
  if (!snapshotPromise || forceRefresh) {
    const base = import.meta.env.BASE_URL || '/';
    const url = `${base}data/signals-snapshot.json${forceRefresh ? `?t=${Date.now()}` : ''}`;
    snapshotPromise = fetch(url).then((resp) => {
      if (!resp.ok) {
        throw new Error('Gagal memuat data snapshot sinyal statis.');
      }
      return resp.json() as Promise<StaticSnapshot>;
    });
  }
  return snapshotPromise;
}

function readLocalHistory(): SignalAnalysis[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveToLocalHistory(sig: SignalAnalysis): SignalAnalysis {
  const existing = readLocalHistory();
  const nextId = existing.length > 0 ? Math.max(...existing.map((x) => x.id ?? 0)) + 1 : 1;
  const entry: SignalAnalysis = { ...sig, id: nextId };
  const merged = [entry, ...existing].slice(0, 60);
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(merged));
  } catch {
    // ignore quota errors
  }
  return entry;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!resp.ok) {
    let message = `Permintaan gagal (HTTP ${resp.status})`;
    try {
      const errBody = await resp.json();
      if (errBody?.detail) {
        message = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // keep fallback message
    }
    throw new Error(message);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  getInstruments: async (): Promise<InstrumentInfo[]> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot();
      return snap.instruments;
    }
    return requestJson<InstrumentInfo[]>('/api/instruments');
  },

  analyzeSignal: async (
    instrument: string,
    style: TradingStyle,
    forceRefresh = false,
  ): Promise<SignalAnalysis> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot(forceRefresh);
      const found = snap.signals?.[instrument]?.[style];
      if (!found) {
        throw new Error(`Snapshot analisa belum tersedia untuk ${instrument} (${style}).`);
      }
      return saveToLocalHistory(found);
    }
    return requestJson<SignalAnalysis>('/api/signals/analyze', {
      method: 'POST',
      body: JSON.stringify({
        instrument,
        style,
        force_refresh: forceRefresh,
      }),
    });
  },

  getDailySignals: async (forceRefresh = false): Promise<SignalAnalysis[]> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot(forceRefresh);
      return snap.daily_signals;
    }
    return requestJson<SignalAnalysis[]>(`/api/signals/daily?force_refresh=${forceRefresh}`);
  },

  getHistory: async (instrument?: string, direction?: string): Promise<HistoryItem[]> => {
    if (IS_STATIC_MODE) {
      let list = readLocalHistory();
      if (list.length === 0) {
        const snap = await loadStaticSnapshot();
        list = snap.daily_signals.map((s, idx) => ({ ...s, id: idx + 1 }));
      }
      return list
        .filter((item) => (!instrument || item.instrument === instrument) && (!direction || item.direction === direction))
        .map((item, idx) => ({
          id: item.id ?? idx + 1,
          instrument: item.instrument,
          display_name: item.display_name,
          category: item.category,
          style: item.style,
          timeframe: item.timeframe,
          direction: item.direction,
          current_price: item.current_price,
          entry: item.entry,
          stop_loss: item.stop_loss,
          take_profit_1: item.take_profit_1,
          take_profit_2: item.take_profit_2,
          sl_pips: item.sl_pips,
          risk_reward_2: item.risk_reward_2,
          confidence: item.confidence,
          decimals: item.decimals,
          pip_size: item.pip_size,
          headline: item.explanation.headline,
          fetched_at_wib: item.fetched_at_wib,
          created_at_utc: item.fetched_at_utc,
          is_daily: item.is_daily,
        }));
    }
    const params = new URLSearchParams();
    if (instrument) params.set('instrument', instrument);
    if (direction) params.set('direction', direction);
    const qs = params.toString();
    return requestJson<HistoryItem[]>(`/api/signals/history${qs ? `?${qs}` : ''}`);
  },

  getHistoryDetail: async (id: number): Promise<SignalAnalysis> => {
    if (IS_STATIC_MODE) {
      const local = readLocalHistory().find((x) => x.id === id);
      if (local) return local;
      const snap = await loadStaticSnapshot();
      const fallback = snap.daily_signals[id - 1];
      if (!fallback) throw new Error('Detail riwayat tidak ditemukan.');
      return fallback;
    }
    return requestJson<SignalAnalysis>(`/api/signals/history/${id}`);
  },

  deleteHistoryItem: async (id: number): Promise<{ deleted: boolean; id: number }> => {
    if (IS_STATIC_MODE) {
      const filtered = readLocalHistory().filter((x) => x.id !== id);
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(filtered));
      return { deleted: true, id };
    }
    return requestJson<{ deleted: boolean; id: number }>(`/api/signals/history/${id}`, {
      method: 'DELETE',
    });
  },

  checkSignalStatus: async (id: number): Promise<SignalStatusCheck> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot(true);
      const record = await api.getHistoryDetail(id);
      const livePrice = snap.latest_prices?.[record.instrument] ?? record.current_price;
      if (record.direction === 'WAIT' || record.entry === null) {
        return {
          history_id: id,
          instrument: record.instrument,
          direction: 'WAIT',
          entry: null,
          stop_loss: null,
          take_profit_1: null,
          take_profit_2: null,
          live_price: livePrice,
          pips_diff: null,
          status: 'WAIT_SIGNAL',
          status_label: 'Sinyal WAIT (tanpa entry)',
          checked_at_wib: snap.generated_at_wib,
        };
      }
      const diff = record.direction === 'BUY' ? livePrice - record.entry : record.entry - livePrice;
      const pipsDiff = Number((diff / record.pip_size).toFixed(1));
      const isProfit = diff >= 0;
      return {
        history_id: id,
        instrument: record.instrument,
        direction: record.direction,
        entry: record.entry,
        stop_loss: record.stop_loss,
        take_profit_1: record.take_profit_1,
        take_profit_2: record.take_profit_2,
        live_price: livePrice,
        pips_diff: pipsDiff,
        status: isProfit ? 'RUNNING_PROFIT' : 'RUNNING_LOSS',
        status_label: isProfit
          ? `Snapshot terbaru (+${pipsDiff} pip)`
          : `Snapshot terbaru (${pipsDiff} pip)`,
        checked_at_wib: snap.generated_at_wib,
      };
    }
    return requestJson<SignalStatusCheck>(`/api/signals/history/${id}/status`);
  },

  runBacktest: async (payload: BacktestRequest): Promise<BacktestResult> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot();
      const exactKey = `${payload.instrument}|${payload.style}|${payload.exit_mode}`;
      const sameTfPartial = `${payload.instrument}|${payload.style}|PARTIAL_BE`;
      const fallbackKey = `${payload.instrument}|h1|PARTIAL_BE`;
      const goldFallback = `XAU/USD|${payload.style}|PARTIAL_BE`;
      const found =
        snap.backtests?.[exactKey] ??
        snap.backtests?.[sameTfPartial] ??
        snap.backtests?.[fallbackKey] ??
        snap.backtests?.[goldFallback];
      if (!found) {
        throw new Error(
          `Pada mode GitHub Pages (statis), backtest pra-hitung tersedia lengkap untuk XAU/USD (M1–W1) dan 5 instrumen utama H1. Jalankan backend FastAPI untuk kombinasi kustom lainnya.`,
        );
      }
      const acctType = payload.account_type ?? 'USD';
      const baseBal = found.metrics.initial_balance || 1000;
      const scale = payload.initial_balance > 0 ? payload.initial_balance / baseBal : 1;
      const r2 = (n: number) => Number((n * scale).toFixed(2));
      return {
        ...found,
        account_type: acctType,
        metrics: {
          ...found.metrics,
          initial_balance: r2(found.metrics.initial_balance),
          final_balance: r2(found.metrics.final_balance),
          net_profit_usd: r2(found.metrics.net_profit_usd),
          max_drawdown_usd: r2(found.metrics.max_drawdown_usd),
          expectancy_usd: r2(found.metrics.expectancy_usd),
        },
        confidence_buckets: found.confidence_buckets.map((b) => ({
          ...b,
          net_profit_usd: r2(b.net_profit_usd),
        })),
        session_buckets: (found.session_buckets ?? []).map((b) => ({
          ...b,
          net_profit_usd: r2(b.net_profit_usd),
        })),
        direction_buckets: (found.direction_buckets ?? []).map((b) => ({
          ...b,
          net_profit_usd: r2(b.net_profit_usd),
        })),
        equity_curve: found.equity_curve.map((pt) => ({
          ...pt,
          balance: r2(pt.balance),
        })),
        trades: found.trades.map((t) => ({
          ...t,
          pnl_usd: r2(t.pnl_usd),
          balance_after: r2(t.balance_after),
        })),
      };
    }
    return requestJson<BacktestResult>('/api/signals/backtest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getBacktestBenchmark: async (
    style: TradingStyle,
    exitMode: BacktestExitMode,
    initialBalance: number,
    riskPercent: number,
    includeSpread: boolean,
    useIntermarketFilter = true,
    avoidLowLiquidity = false,
  ): Promise<BenchmarkSummaryItem[]> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot();
      return snap.benchmark_intraday ?? [];
    }
    const params = new URLSearchParams({
      style,
      exit_mode: exitMode,
      initial_balance: String(initialBalance),
      risk_percent: String(riskPercent),
      include_spread: String(includeSpread),
      use_intermarket_filter: String(useIntermarketFilter),
      avoid_low_liquidity_session: String(avoidLowLiquidity),
    });
    return requestJson<BenchmarkSummaryItem[]>(`/api/signals/backtest/benchmark?${params.toString()}`);
  },

  getGoldDeepBacktest: async (
    initialBalance: number,
    riskPercent: number,
    useIntermarketFilter = true,
    avoidLowLiquidity = false,
  ): Promise<GoldDeepBacktestResult> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot();
      if (!snap.gold_deep) {
        throw new Error('Data Audit Mendalam Gold belum tersedia di snapshot.');
      }
      return snap.gold_deep;
    }
    const params = new URLSearchParams({
      initial_balance: String(initialBalance),
      risk_percent: String(riskPercent),
      use_intermarket_filter: String(useIntermarketFilter),
      avoid_low_liquidity_session: String(avoidLowLiquidity),
    });
    return requestJson<GoldDeepBacktestResult>(`/api/signals/backtest/gold-deep?${params.toString()}`);
  },

  getLivePrice: async (
    instrument: string,
  ): Promise<{ instrument: string; price: number; decimals: number; source: string }> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot(true);
      const inst = snap.instruments.find((i) => i.id === instrument);
      const price = snap.latest_prices?.[instrument] ?? 0;
      return {
        instrument,
        price,
        decimals: inst?.decimals ?? 2,
        source: `Snapshot GitHub Actions (${snap.generated_at_wib})`,
      };
    }
    return requestJson<{ instrument: string; price: number; decimals: number; source: string }>(
      `/api/price?instrument=${encodeURIComponent(instrument)}`,
    );
  },

  calculateLot: async (payload: CalculatorRequest): Promise<CalculatorResult> => {
    if (IS_STATIC_MODE) {
      const snap = await loadStaticSnapshot();
      const snapPrice = snap.latest_prices?.[payload.instrument];
      return calculateLotClient(payload, snapPrice);
    }
    return requestJson<CalculatorResult>('/api/calculator/lot', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export function formatPrice(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMoney(
  value: number | null | undefined,
  accountType: 'USD' | 'USC' = 'USD',
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const formatted = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? '-' : '';
  if (accountType === 'USC') {
    return `${sign}${formatted} USC`;
  }
  return `${sign}$${formatted}`;
}

export function formatIdr(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}
