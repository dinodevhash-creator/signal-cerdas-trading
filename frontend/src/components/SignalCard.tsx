import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  PauseCircle,
  ShieldAlert,
} from 'lucide-react';
import { formatPrice } from '../services/api';
import type { CalculatorPrefill, SignalAnalysis } from '../types/trading';
import { CandlestickChart } from './CandlestickChart';

interface SignalCardProps {
  signal: SignalAnalysis;
  onSendToCalculator: (prefill: CalculatorPrefill) => void;
}

export function SignalCard({ signal, onSendToCalculator }: SignalCardProps) {
  const dirIcon =
    signal.direction === 'BUY' ? (
      <ArrowUpRight size={17} />
    ) : signal.direction === 'SELL' ? (
      <ArrowDownRight size={17} />
    ) : (
      <PauseCircle size={17} />
    );

  const handleOpenCalc = () => {
    const slPips =
      signal.sl_pips ??
      Math.max(10, Math.round((signal.indicators.atr14 * 1.4) / signal.pip_size));
    onSendToCalculator({
      instrument: signal.instrument,
      entryPrice: signal.entry ?? signal.current_price,
      slPips,
      tpPips: signal.tp2_pips ?? Math.round(slPips * 2),
      direction: signal.direction,
      timeframe: signal.timeframe,
    });
  };

  return (
    <div className="signal-layout">
      {/* Left column: Summary Card + Interactive Chart */}
      <div className="signal-stack">
        <div className="panel panel-pad">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className={`dir-badge lg ${signal.direction}`}>
                  {dirIcon}
                  {signal.direction}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 20,
                    fontWeight: 700,
                  }}
                >
                  {signal.display_name}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    padding: '2px 8px',
                    borderRadius: 5,
                    background: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {signal.timeframe} · HTF {signal.htf_timeframe}
                </span>
              </div>
              <p style={{ margin: '10px 0 0', color: 'var(--text-secondary)', fontSize: 13.5 }}>
                {signal.explanation.summary}
              </p>
            </div>

            <button
              id="btn-send-to-calculator"
              type="button"
              className="btn btn-primary"
              onClick={handleOpenCalc}
            >
              <Calculator size={16} />
              <span>Hitung Lot</span>
              <ArrowRight size={15} />
            </button>
          </div>

          {/* Key Price Levels */}
          <div className="levels-grid">
            <div className="level-cell">
              <div className="level-label">
                {signal.direction === 'WAIT' ? 'Harga Saat Ini' : 'Entry Referensi'}
              </div>
              <div className="level-value entry">
                {formatPrice(signal.entry ?? signal.current_price, signal.decimals)}
              </div>
              <div className="level-sub">
                {signal.direction === 'WAIT' ? 'Belum ada entry' : `Setup ${signal.style}`}
              </div>
            </div>

            <div className="level-cell">
              <div className="level-label">Stop Loss</div>
              <div className="level-value sl">
                {formatPrice(signal.stop_loss, signal.decimals)}
              </div>
              <div className="level-sub">
                {signal.sl_pips !== null ? `Jarak ${signal.sl_pips} pip` : 'Menunggu konfirmasi'}
              </div>
            </div>

            <div className="level-cell">
              <div className="level-label">Take Profit 1</div>
              <div className="level-value tp">
                {formatPrice(signal.take_profit_1, signal.decimals)}
              </div>
              <div className="level-sub">
                {signal.risk_reward_1 !== null
                  ? `R:R 1 : ${signal.risk_reward_1} (${signal.tp1_pips} pip)`
                  : '—'}
              </div>
            </div>

            <div className="level-cell">
              <div className="level-label">Take Profit 2</div>
              <div className="level-value tp">
                {formatPrice(signal.take_profit_2, signal.decimals)}
              </div>
              <div className="level-sub">
                {signal.risk_reward_2 !== null
                  ? `R:R 1 : ${signal.risk_reward_2} (${signal.tp2_pips} pip)`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Confidence Bar */}
          <div style={{ marginTop: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
              }}
            >
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                Skor Konfluensi Mesin
              </span>
              <span className="mono" style={{ fontWeight: 700 }}>
                {signal.confidence}%
              </span>
            </div>
            <div className="confidence-wrap">
              <div className="confidence-track">
                <div
                  className={`confidence-fill ${signal.direction}`}
                  style={{ width: `${signal.confidence}%` }}
                />
              </div>
            </div>
          </div>

          {signal.session_warning && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--wait-bg)',
                color: 'var(--wait-text)',
                fontSize: 12,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{signal.session_warning}</span>
            </div>
          )}

          {signal.data_note && (
            <div
              style={{
                marginTop: 12,
                fontSize: 11.5,
                color: 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={13} />
              <span>{signal.data_note}</span>
            </div>
          )}
        </div>

        {/* Interactive Candlestick Chart */}
        <CandlestickChart signal={signal} />
      </div>

      {/* Right column: Intermarket, Indicators, Confluence, Invalidation & Checklist */}
      <div className="signal-stack">
        {signal.intermarket && signal.intermarket.length > 0 && (
          <div className="panel panel-pad">
            <h3 className="panel-title" style={{ marginBottom: 12 }}>
              Konfirmasi Intermarket (Makro & Korelasi)
            </h3>
            <div className="confluence-list">
              {signal.intermarket.map((im) => {
                const badgeClass =
                  im.alignment === 'SUPPORTING'
                    ? 'BULLISH'
                    : im.alignment === 'CONFLICTING'
                      ? 'BEARISH'
                      : 'NEUTRAL';
                const badgeText =
                  im.alignment === 'SUPPORTING'
                    ? 'MENDUKUNG'
                    : im.alignment === 'CONFLICTING'
                      ? 'BERLAWANAN'
                      : 'NETRAL';
                return (
                  <div key={im.symbol} className="confluence-row">
                    <div className="confluence-top">
                      <span className="confluence-factor">
                        {im.symbol}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                          ({im.correlation === 'NEGATIVE' ? 'Korelasi −' : 'Korelasi +'})
                        </span>
                      </span>
                      <span className={`mini-tag ${badgeClass}`}>{badgeText}</span>
                    </div>
                    <p className="confluence-detail">{im.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="panel panel-pad">
          <h3 className="panel-title" style={{ marginBottom: 12 }}>
            Angka Indikator & Struktur
          </h3>
          <div className="indicator-strip">
            <div className="ind-tile">
              <div className="ind-name">RSI (14)</div>
              <div className="ind-val">{signal.indicators.rsi14.toFixed(1)}</div>
            </div>
            <div className="ind-tile">
              <div className="ind-name">ATR (14)</div>
              <div className="ind-val">{signal.indicators.atr14}</div>
            </div>
            <div className="ind-tile">
              <div className="ind-name">Tren {signal.htf_timeframe}</div>
              <div
                className="ind-val"
                style={{
                  color:
                    signal.indicators.htf_trend === 'BULLISH'
                      ? 'var(--bull-text)'
                      : signal.indicators.htf_trend === 'BEARISH'
                        ? 'var(--bear-text)'
                        : 'var(--text-secondary)',
                }}
              >
                {signal.indicators.htf_trend}
              </div>
            </div>
            <div className="ind-tile">
              <div className="ind-name">EMA 20</div>
              <div className="ind-val">
                {formatPrice(signal.indicators.ema20, signal.decimals)}
              </div>
            </div>
            <div className="ind-tile">
              <div className="ind-name">Support</div>
              <div className="ind-val" style={{ color: 'var(--bull-text)' }}>
                {formatPrice(signal.structure.nearest_support, signal.decimals)}
              </div>
            </div>
            <div className="ind-tile">
              <div className="ind-name">Resistance</div>
              <div className="ind-val" style={{ color: 'var(--bear-text)' }}>
                {formatPrice(signal.structure.nearest_resistance, signal.decimals)}
              </div>
            </div>
          </div>
        </div>

        <div className="panel panel-pad">
          <h3 className="panel-title" style={{ marginBottom: 12 }}>
            Alasan & Konfluensi Analisa
          </h3>
          <div className="confluence-list">
            {signal.confluence.map((item) => (
              <div key={item.factor} className="confluence-row">
                <div className="confluence-top">
                  <span className="confluence-factor">{item.factor}</span>
                  <span className={`mini-tag ${item.status}`}>{item.status}</span>
                </div>
                <p className="confluence-detail">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="invalidation-box">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 600,
                marginBottom: 4,
              }}
            >
              <ShieldAlert size={14} />
              <span>Batas Invalidasi</span>
            </div>
            <div>{signal.explanation.invalidation}</div>
          </div>

          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
              Checklist Sebelum Entry Manual
            </div>
            <ul className="checklist">
              {signal.explanation.checklist.map((step, i) => (
                <li key={i}>
                  <CheckCircle2
                    size={14}
                    style={{ color: 'var(--gold-primary)', flexShrink: 0, marginTop: 2 }}
                  />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
