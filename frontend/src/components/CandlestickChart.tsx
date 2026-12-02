import { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  CandlestickChart as CandleIcon,
  Check,
  Copy,
  ExternalLink,
  Layers,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type { SignalAnalysis } from '../types/trading';
import {
  TradingViewChart,
  getTradingViewExternalUrl,
  getTradingViewSymbol,
} from './TradingViewChart';

type ChartMode = 'tradingview' | 'overlay';

const CHART_MODE_STORAGE_KEY = 'signalcerdas_chart_mode';

function loadSavedChartMode(): ChartMode {
  try {
    const saved = window.localStorage.getItem(CHART_MODE_STORAGE_KEY);
    if (saved === 'tradingview' || saved === 'overlay') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return 'tradingview';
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>(() => loadSavedChartMode());
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tvSymbol = getTradingViewSymbol(signal.instrument);
  const tvExternalUrl = getTradingViewExternalUrl(signal.instrument, signal.timeframe || signal.style);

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
      // Fallback for older/non-HTTPS contexts
      setCopiedId(null);
    }
  };

  useEffect(() => {
    if (chartMode !== 'overlay') return;
    const el = containerRef.current;
    if (!el || signal.candles.length === 0) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#121721' },
        textColor: '#98a4b8',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.05)' },
      },
      crosshair: {
        vertLine: { color: 'rgba(229, 184, 75, 0.45)', labelBackgroundColor: '#1d2636' },
        horzLine: { color: 'rgba(229, 184, 75, 0.45)', labelBackgroundColor: '#1d2636' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 420,
    });

    const priceFormat = {
      type: 'price' as const,
      precision: signal.decimals,
      minMove: Number((1 / Math.pow(10, signal.decimals)).toFixed(signal.decimals)),
    };

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#22c985',
      downColor: '#f25c5c',
      borderVisible: false,
      wickUpColor: '#22c985',
      wickDownColor: '#f25c5c',
      priceFormat,
    });

    candleSeries.setData(
      signal.candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    if (signal.ema20_series.length > 0) {
      const ema20 = chart.addSeries(LineSeries, {
        color: '#e5b84b',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat,
      });
      ema20.setData(
        signal.ema20_series.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        })),
      );
    }

    if (signal.ema50_series.length > 0) {
      const ema50 = chart.addSeries(LineSeries, {
        color: '#60a5fa',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat,
      });
      ema50.setData(
        signal.ema50_series.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        })),
      );
    }

    // Signal level overlays
    if (signal.entry !== null) {
      candleSeries.createPriceLine({
        price: signal.entry,
        color: '#60a5fa',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `ENTRY (${signal.direction})`,
      });
    }

    if (signal.stop_loss !== null) {
      candleSeries.createPriceLine({
        price: signal.stop_loss,
        color: '#f25c5c',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'STOP LOSS',
      });
    }

    if (signal.take_profit_1 !== null) {
      candleSeries.createPriceLine({
        price: signal.take_profit_1,
        color: '#22c985',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'TP 1',
      });
    }

    if (signal.take_profit_2 !== null) {
      candleSeries.createPriceLine({
        price: signal.take_profit_2,
        color: '#10b981',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: 'TP 2',
      });
    }

    // Nearest structural support & resistance
    if (signal.structure.nearest_support !== null) {
      candleSeries.createPriceLine({
        price: signal.structure.nearest_support,
        color: 'rgba(34, 201, 133, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'Support',
      });
    }

    if (signal.structure.nearest_resistance !== null) {
      candleSeries.createPriceLine({
        price: signal.structure.nearest_resistance,
        color: 'rgba(242, 92, 92, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'Resistance',
      });
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [signal, chartMode]);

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
            {chartMode === 'tradingview' ? (
              <>
                TradingView Spot Live ({tvSymbol}) · WIB · Toolbar Gambar &amp; Indikator Aktif
              </>
            ) : (
              <>
                Sumber: {signal.data_source} · Update {signal.fetched_at_wib}
              </>
            )}
          </div>
        </div>

        <div className="chart-header-actions">
          <div className="chart-mode-switch" role="group" aria-label="Pilih mode grafik">
            <button
              id="btn-chart-mode-tv"
              type="button"
              className={`chart-mode-btn ${chartMode === 'tradingview' ? 'active' : ''}`}
              onClick={() => handleModeChange('tradingview')}
            >
              <CandleIcon size={13} />
              <span>TradingView Live</span>
            </button>
            <button
              id="btn-chart-mode-overlay"
              type="button"
              className={`chart-mode-btn ${chartMode === 'overlay' ? 'active' : ''}`}
              onClick={() => handleModeChange('overlay')}
            >
              <Layers size={13} />
              <span>Overlay Sinyal AI</span>
            </button>
          </div>

          {chartMode === 'tradingview' && (
            <div className="chart-tv-tools">
              <button
                id="btn-tv-expand"
                type="button"
                className="chart-tool-btn"
                title={expanded ? 'Kembalikan tinggi normal' : 'Perluas tinggi chart'}
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span>{expanded ? 'Normal' : 'Perluas'}</span>
              </button>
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
            </div>
          )}
        </div>
      </div>

      {chartMode === 'tradingview' ? (
        <>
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
                Klik angka untuk menyalin harga ke MT4/MT5 · Pilih{' '}
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => handleModeChange('overlay')}
                >
                  Overlay Sinyal AI
                </button>{' '}
                untuk melihat garis Entry/SL/TP otomatis.
              </div>
            </div>
          )}

          <TradingViewChart
            instrument={signal.instrument}
            style={signal.style}
            timeframe={signal.timeframe}
            expanded={expanded}
          />
        </>
      ) : (
        <>
          <div className="overlay-legend-bar">
            <div className="chart-legend">
              <span className="legend-dot">
                <span className="legend-swatch" style={{ background: '#e5b84b' }} />
                EMA 20
              </span>
              <span className="legend-dot">
                <span className="legend-swatch" style={{ background: '#60a5fa' }} />
                EMA 50
              </span>
              {signal.direction !== 'WAIT' && (
                <>
                  <span className="legend-dot">
                    <span className="legend-swatch" style={{ background: '#f25c5c' }} />
                    SL
                  </span>
                  <span className="legend-dot">
                    <span className="legend-swatch" style={{ background: '#22c985' }} />
                    TP 1 / TP 2
                  </span>
                </>
              )}
              <span className="legend-dot">
                <span className="legend-swatch" style={{ background: 'rgba(148, 163, 184, 0.7)' }} />
                Support / Resistance
              </span>
            </div>
          </div>
          <div className="chart-box" ref={containerRef} />
        </>
      )}
    </div>
  );
}

