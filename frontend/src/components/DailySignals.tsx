import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  LineChart,
  Loader2,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import { api, formatPrice } from '../services/api';
import type { CalculatorPrefill, SignalAnalysis } from '../types/trading';

interface DailySignalsProps {
  onOpenDetail: (signal: SignalAnalysis) => void;
  onSendToCalculator: (prefill: CalculatorPrefill) => void;
}

export function DailySignals({ onOpenDetail, onSendToCalculator }: DailySignalsProps) {
  const [signals, setSignals] = useState<SignalAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDaily = async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await api.getDailySignals(forceRefresh);
      setSignals(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Signal Harian.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDaily(false);
  }, []);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 className="panel-title" style={{ fontSize: 17 }}>
            Ringkasan Signal Harian (Intraday H1)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            Pemindaian otomatis instrumen utama (XAU/USD, EUR/USD, GBP/USD, USD/JPY, BTC/USD) disimpan per hari WIB.
          </p>
        </div>

        <button
          id="btn-refresh-daily"
          type="button"
          className="btn btn-secondary"
          disabled={loading || refreshing}
          onClick={() => void loadDaily(true)}
        >
          <RefreshCw size={15} className={refreshing ? 'spinner' : ''} />
          <span>{refreshing ? 'Memperbarui...' : 'Perbarui Signal Harian'}</span>
        </button>
      </div>

      {error && (
        <div className="alert-error" role="alert">
          <AlertCircle size={17} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="panel empty-state">
          <Loader2 size={28} className="spinner" style={{ color: 'var(--gold-primary)' }} />
          <p style={{ marginTop: 12 }}>Memindai 5 instrumen utama untuk Signal Harian...</p>
        </div>
      ) : (
        <div className="daily-grid">
          {signals.map((sig) => {
            const DirIcon =
              sig.direction === 'BUY'
                ? ArrowUpRight
                : sig.direction === 'SELL'
                  ? ArrowDownRight
                  : PauseCircle;

            return (
              <article key={sig.instrument} className="daily-card">
                <div className="daily-card-top">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 18,
                          fontWeight: 700,
                        }}
                      >
                        {sig.display_name}
                      </span>
                      <span
                        className="mono"
                        style={{ fontSize: 11, color: 'var(--text-muted)' }}
                      >
                        {sig.timeframe}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Update {sig.fetched_at_wib} · Tren {sig.htf_timeframe}:{' '}
                      <strong>{sig.indicators.htf_trend}</strong>
                    </div>
                  </div>
                  <span className={`dir-badge ${sig.direction}`}>
                    <DirIcon size={15} />
                    {sig.direction}
                  </span>
                </div>

                <div className="levels-grid" style={{ marginTop: 0 }}>
                  <div className="level-cell" style={{ padding: 9 }}>
                    <div className="level-label">
                      {sig.direction === 'WAIT' ? 'Harga' : 'Entry'}
                    </div>
                    <div className="level-value entry" style={{ fontSize: 13.5 }}>
                      {formatPrice(sig.entry ?? sig.current_price, sig.decimals)}
                    </div>
                  </div>
                  <div className="level-cell" style={{ padding: 9 }}>
                    <div className="level-label">SL</div>
                    <div className="level-value sl" style={{ fontSize: 13.5 }}>
                      {formatPrice(sig.stop_loss, sig.decimals)}
                    </div>
                  </div>
                  <div className="level-cell" style={{ padding: 9 }}>
                    <div className="level-label">TP 1</div>
                    <div className="level-value tp" style={{ fontSize: 13.5 }}>
                      {formatPrice(sig.take_profit_1, sig.decimals)}
                    </div>
                  </div>
                  <div className="level-cell" style={{ padding: 9 }}>
                    <div className="level-label">TP 2</div>
                    <div className="level-value tp" style={{ fontSize: 13.5 }}>
                      {formatPrice(sig.take_profit_2, sig.decimals)}
                    </div>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {sig.explanation.summary}
                </p>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>
                    RSI(14): <strong className="mono">{sig.indicators.rsi14.toFixed(1)}</strong>
                  </span>
                  <span>
                    Keyakinan: <strong className="mono">{sig.confidence}%</strong>
                  </span>
                  <span>
                    R:R:{' '}
                    <strong className="mono">
                      {sig.risk_reward_2 ? `1:${sig.risk_reward_2}` : '—'}
                    </strong>
                  </span>
                </div>

                <div className="daily-card-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 36, flex: 1, fontSize: 12.5 }}
                    onClick={() => onOpenDetail(sig)}
                  >
                    <LineChart size={14} />
                    <span>Buka Chart & Detail</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ height: 36 }}
                    onClick={() => {
                      const slPips =
                        sig.sl_pips ??
                        Math.max(10, Math.round((sig.indicators.atr14 * 1.4) / sig.pip_size));
                      onSendToCalculator({
                        instrument: sig.instrument,
                        entryPrice: sig.entry ?? sig.current_price,
                        slPips,
                        tpPips: sig.tp2_pips ?? Math.round(slPips * 2),
                        direction: sig.direction,
                        timeframe: sig.timeframe,
                      });
                    }}
                  >
                    <Calculator size={14} />
                    <span>Lot</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
