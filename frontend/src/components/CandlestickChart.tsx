import { Suspense, lazy, useState } from 'react';
import {
  CandlestickChart as CandleIcon,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import type { SignalAnalysis } from '../types/trading';
import {
  TradingViewChart,
  getTradingViewExternalUrl,
  getTradingViewSymbol,
} from './TradingViewChart';

const LazyVelaChart = lazy(() => import('./VelaChart'));

type ChartMode = 'vela' | 'tradingview';

const CHART_MODE_STORAGE_KEY = 'signalcerdas_chart_mode_v2';

function loadSavedChartMode(): ChartMode {
  try {
    const saved = window.localStorage.getItem(CHART_MODE_STORAGE_KEY);
    if (saved === 'vela' || saved === 'tradingview') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return 'vela';
}

interface CandlestickChartProps {
  signal: SignalAnalysis;
}

interface QuickLevelItem {
  id: string;
  label: string;
  price: number;
  tone: 'entry' | 'sl' | 'tp' | 'support' | 'resistance';
}

export function CandlestickChart({ signal }: CandlestickChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>(() => loadSavedChartMode());
  const [showSignalLevels, setShowSignalLevels] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tvSymbol = getTradingViewSymbol(signal.instrument);
  const tvExternalUrl = getTradingViewExternalUrl(
    signal.instrument,
    signal.timeframe || signal.style,
  );

  const handleModeChange = (mode: ChartMode) => {
    setChartMode(mode);
    try {
      window.localStorage.setItem(CHART_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopyPrice = async (id: string, price: number) => {
    const formatted = price.toFixed(signal.decimals);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      setCopiedId(null);
    }
  };

  const quickLevels: QuickLevelItem[] = [];
  if (signal.entry !== null) {
    quickLevels.push({
      id: 'entry',
      label: `Entry (${signal.direction})`,
      price: signal.entry,
      tone: 'entry',
    });
  }
  if (signal.stop_loss !== null) {
    quickLevels.push({ id: 'sl', label: 'Stop Loss', price: signal.stop_loss, tone: 'sl' });
  }
  if (signal.take_profit_1 !== null) {
    quickLevels.push({ id: 'tp1', label: 'TP 1', price: signal.take_profit_1, tone: 'tp' });
  }
  if (signal.take_profit_2 !== null) {
    quickLevels.push({ id: 'tp2', label: 'TP 2', price: signal.take_profit_2, tone: 'tp' });
  }
  if (signal.structure.nearest_support !== null) {
    quickLevels.push({
      id: 'support',
      label: 'Support',
      price: signal.structure.nearest_support,
      tone: 'support',
    });
  }
  if (signal.structure.nearest_resistance !== null) {
    quickLevels.push({
      id: 'resistance',
      label: 'Resistance',
      price: signal.structure.nearest_resistance,
      tone: 'resistance',
    });
  }

  return (
    <div className="panel">
      <div className="panel-header chart-panel-header">
        <div>
          <h3 className="panel-title">
            Grafik {signal.instrument} · {signal.timeframe}
          </h3>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
            {chartMode === 'vela' ? (
              <>
                Vela™ by LuxAlgo (WebGL2 · WIB) · {signal.data_source} · Update{' '}
                {signal.fetched_at_wib}
              </>
            ) : (
              <>
                TradingView Spot Live ({tvSymbol}) · WIB · Toolbar Gambar &amp; Indikator Aktif
              </>
            )}
          </div>
        </div>

        <div className="chart-header-actions">
          <div className="chart-mode-switch" role="group" aria-label="Pilih mesin grafik">
            <button
              id="btn-chart-mode-vela"
              type="button"
              className={`chart-mode-btn ${chartMode === 'vela' ? 'active' : ''}`}
              onClick={() => handleModeChange('vela')}
            >
              <Sparkles size={13} />
              <span>Vela LuxAlgo</span>
            </button>
            <button
              id="btn-chart-mode-tv"
              type="button"
              className={`chart-mode-btn ${chartMode === 'tradingview' ? 'active' : ''}`}
              onClick={() => handleModeChange('tradingview')}
            >
              <CandleIcon size={13} />
              <span>TradingView Spot</span>
            </button>
          </div>

          <div className="chart-tv-tools">
            {chartMode === 'vela' && (
              <button
                id="btn-vela-toggle-levels"
                type="button"
                className={`chart-tool-btn ${showSignalLevels ? 'active' : ''}`}
                title="Tampilkan atau sembunyikan garis otomatis Entry/SL/TP/S&R di chart Vela"
                onClick={() => setShowSignalLevels((prev) => !prev)}
              >
                {showSignalLevels ? <Eye size={13} /> : <EyeOff size={13} />}
                <span>Level AI</span>
              </button>
            )}

            <button
              id="btn-chart-expand"
              type="button"
              className="chart-tool-btn"
              title={expanded ? 'Kembalikan tinggi normal' : 'Perluas tinggi chart'}
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              <span>{expanded ? 'Normal' : 'Perluas'}</span>
            </button>

            {chartMode === 'vela' ? (
              <a
                className="chart-tool-btn"
                href="https://vela.luxalgo.com/chart"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka platform penuh Vela by LuxAlgo"
              >
                <ExternalLink size={13} />
                <span>Vela Web</span>
              </a>
            ) : (
              <a
                className="chart-tool-btn"
                href={tvExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Buka chart di situs TradingView"
              >
                <ExternalLink size={13} />
                <span>TradingView</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {quickLevels.length > 0 && (
        <div className="tv-level-strip" aria-label="Level sinyal cepat untuk disalin">
          <div className="tv-level-chips">
            {quickLevels.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                className={`tv-level-chip tone-${lvl.tone}`}
                onClick={() => void handleCopyPrice(lvl.id, lvl.price)}
                title={`Klik untuk menyalin ${lvl.label}: ${lvl.price.toFixed(signal.decimals)}`}
              >
                <span className="tv-level-label">{lvl.label}</span>
                <span className="tv-level-price">{lvl.price.toFixed(signal.decimals)}</span>
                {copiedId === lvl.id ? (
                  <Check size={12} className="tv-copy-ok" />
                ) : (
                  <Copy size={11} className="tv-copy-icon" />
                )}
              </button>
            ))}
          </div>
          <div className="tv-level-hint">
            {chartMode === 'vela' ? (
              <>
                Klik angka untuk salin ke MT4/MT5 · Garis Entry/SL/TP/S&amp;R &amp; EMA 20/50
                tergambar otomatis di Vela (70+ indikator &amp; Order Block/FVG/Fibonacci di
                toolbar).
              </>
            ) : (
              <>
                Klik angka untuk menyalin harga ke MT4/MT5 · Pilih{' '}
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => handleModeChange('vela')}
                >
                  Vela LuxAlgo
                </button>{' '}
                untuk melihat garis Entry/SL/TP/S&amp;R tergambar otomatis di chart.
              </>
            )}
          </div>
        </div>
      )}

      {chartMode === 'vela' ? (
        <Suspense
          fallback={
            <div className={`vela-chart-shell vela-loading ${expanded ? 'expanded' : ''}`}>
              <Loader2 size={22} className="spinner" />
              <span>Memuat engine Vela™ by LuxAlgo (WebGL2)...</span>
            </div>
          }
        >
          <LazyVelaChart
            signal={signal}
            showSignalLevels={showSignalLevels}
            expanded={expanded}
          />
        </Suspense>
      ) : (
        <TradingViewChart
          instrument={signal.instrument}
          style={signal.style}
          timeframe={signal.timeframe}
          expanded={expanded}
        />
      )}
    </div>
  );
}


