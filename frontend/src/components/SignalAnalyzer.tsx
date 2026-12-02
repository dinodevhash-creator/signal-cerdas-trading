import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../services/api';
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

const STYLE_OPTIONS: { id: TradingStyle; label: string; tf: string }[] = [
  { id: 'scalping', label: 'Scalping', tf: 'M15' },
  { id: 'intraday', label: 'Intraday', tf: 'H1' },
  { id: 'swing', label: 'Swing', tf: 'D1' },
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
    activeSignal?.style ?? 'intraday',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeSignal) {
      setSelectedInstrument(activeSignal.instrument);
      setSelectedStyle(activeSignal.style);
    }
  }, [activeSignal]);

  const runAnalysis = async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.analyzeSignal(selectedInstrument, selectedStyle, forceRefresh);
      onSignalLoaded(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan analisa sinyal.');
    } finally {
      setLoading(false);
    }
  };

  // Run initial analysis automatically once when user lands with no signal yet
  useEffect(() => {
    if (!activeSignal) {
      void runAnalysis(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grouped = instruments.reduce<Record<string, InstrumentInfo[]>>((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {});

  return (
    <div>
      <div className="panel panel-pad" style={{ marginBottom: 18 }}>
        <div className="analyzer-controls">
          <div className="field-group">
            <label htmlFor="select-instrument" className="field-label">
              <span>Instrumen Pasar</span>
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                Forex · Emas · Crypto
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
              <span>Gaya Trading & Timeframe</span>
              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                Multi-timeframe
              </span>
            </span>
            <div className="segmented" role="group" aria-label="Pilih Gaya Trading">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  id={`btn-style-${opt.id}`}
                  type="button"
                  className={`seg-btn ${selectedStyle === opt.id ? 'active' : ''}`}
                  onClick={() => setSelectedStyle(opt.id)}
                >
                  <span>{opt.label}</span>
                  <span className="seg-tf">{opt.tf}</span>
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
          <span>3. Validasi Entry, SL, TP & R:R</span>
          <span>→</span>
          <span>4. Susun penjelasan terverifikasi</span>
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
