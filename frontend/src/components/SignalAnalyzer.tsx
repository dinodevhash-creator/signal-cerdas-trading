import { useEffect, useState } from 'react';
import { AlertCircle, Info, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { IS_STATIC_MODE, api } from '../services/api';
import type {
  CalculatorPrefill,
  InstrumentInfo,
  SignalAnalysis,
  TradingStyle,
} from '../types/trading';
import { SignalCard } from './SignalCard';

interface SignalAnalyzerProps {
  instruments: InstrumentInfo[];
  activeSignal: SignalAnalysis | null;
  onSignalLoaded: (signal: SignalAnalysis) => void;
  onSendToCalculator: (prefill: CalculatorPrefill) => void;
}

const TIMEFRAME_OPTIONS: { id: TradingStyle; tf: string; hint: string }[] = [
  { id: 'm1', tf: 'M1', hint: 'Ultra Scalp · HTF M15' },
  { id: 'm5', tf: 'M5', hint: 'Scalp Cepat · HTF H1' },
  { id: 'm15', tf: 'M15', hint: 'Scalping · HTF H1' },
  { id: 'm30', tf: 'M30', hint: 'Intraday Cepat · HTF H4' },
  { id: 'h1', tf: 'H1', hint: 'Intraday · HTF D1' },
  { id: 'h4', tf: 'H4', hint: 'Swing Pendek · HTF D1' },
  { id: 'd1', tf: 'D1', hint: 'Swing · HTF W1' },
  { id: 'w1', tf: 'W1', hint: 'Mingguan / Makro' },
];

export function SignalAnalyzer({
  instruments,
  activeSignal,
  onSignalLoaded,
  onSendToCalculator,
}: SignalAnalyzerProps) {
  const [selectedInstrument, setSelectedInstrument] = useState<string>(
    activeSignal?.instrument ?? 'XAU/USD',
  );
  const [selectedStyle, setSelectedStyle] = useState<TradingStyle>(
    activeSignal?.style ?? 'h1',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeSignal) {
      setSelectedInstrument(activeSignal.instrument);
      setSelectedStyle(activeSignal.style);
    }
  }, [activeSignal]);

  const runAnalysis = async (
    forceRefresh = false,
    instOverride = selectedInstrument,
    styleOverride = selectedStyle,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.analyzeSignal(instOverride, styleOverride, forceRefresh);
      onSignalLoaded(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan analisa sinyal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeSignal) {
      void runAnalysis(false, selectedInstrument, selectedStyle);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grouped = instruments.reduce<Record<string, InstrumentInfo[]>>((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  const currentTfMeta = TIMEFRAME_OPTIONS.find((o) => o.id === selectedStyle);

  return (
    <div>
      <div className="panel panel-pad" style={{ marginBottom: 18 }}>
        <div className="analyzer-controls">
          <div className="field-group">
            <label htmlFor="select-instrument" className="field-label">
              <span>Instrumen Pasar</span>
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                Forex · Emas · Perak · Crypto
              </span>
            </label>
            <select
              id="select-instrument"
              className="select-control"
              value={selectedInstrument}
              onChange={(e) => setSelectedInstrument(e.target.value)}
            >
              {Object.entries(grouped).map(([category, list]) => (
                <optgroup key={category} label={category}>
                  {list.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.display_name} — {inst.description}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="field-group">
            <span className="field-label">
              <span>Timeframe (M1 – W1)</span>
              <span style={{ color: 'var(--gold-primary)', fontWeight: 500 }}>
                {currentTfMeta?.hint ?? ''}
              </span>
            </span>
            <div className="tf-bar" role="group" aria-label="Pilih Timeframe">
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  id={`btn-tf-${opt.id}`}
                  type="button"
                  title={opt.hint}
                  className={`tf-btn ${selectedStyle === opt.id ? 'active' : ''}`}
                  onClick={() => setSelectedStyle(opt.id)}
                >
                  {opt.tf}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              id="btn-run-analysis"
              type="button"
              className="btn btn-primary"
              disabled={loading}
              onClick={() => void runAnalysis(false)}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="spinner" />
                  <span>Menganalisa...</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  <span>Analisa Sekarang</span>
                </>
              )}
            </button>

            <button
              id="btn-force-refresh"
              type="button"
              className="btn btn-secondary"
              disabled={loading}
              title="Ambil data candle terbaru tanpa cache"
              onClick={() => void runAnalysis(true)}
            >
              <RefreshCw size={15} className={loading ? 'spinner' : ''} />
            </button>
          </div>
        </div>

        {IS_STATIC_MODE && (selectedStyle === 'm1' || selectedStyle === 'm5') && (
          <div
            style={{
              marginBottom: 10,
              padding: '8px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--info-bg)',
              color: 'var(--info-text)',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Info size={14} style={{ flexShrink: 0 }} />
            <span>
              Pada mode GitHub Pages (statis), snapshot M1/M5 diperbarui otomatis setiap 30 menit oleh GitHub Actions. Untuk candle M1/M5 real-time per detik, jalankan versi Full-Stack Docker/Lokal.
            </span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--text-muted)',
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <span>1. Ambil data candle live</span>
          <span>→</span>
          <span>2. Hitung EMA, RSI, MACD, ATR & Struktur S/R</span>
          <span>→</span>
          <span>3. Cek Konfirmasi Intermarket (DXY/US10Y/Silver/ETH)</span>
          <span>→</span>
          <span>4. Validasi Entry, SL, TP & Penjelasan</span>
        </div>
      </div>

      {error && (
        <div className="alert-error" role="alert">
          <AlertCircle size={17} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {loading && !activeSignal ? (
        <div className="panel empty-state">
          <Loader2 size={28} className="spinner" style={{ color: 'var(--gold-primary)' }} />
          <p style={{ marginTop: 12 }}>
            Mengambil data candle pasar dan menghitung indikator teknikal...
          </p>
        </div>
      ) : activeSignal ? (
        <SignalCard signal={activeSignal} onSendToCalculator={onSendToCalculator} />
      ) : null}
    </div>
  );
}
