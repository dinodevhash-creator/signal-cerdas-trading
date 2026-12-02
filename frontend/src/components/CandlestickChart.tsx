import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { SignalAnalysis } from '../types/trading';

interface CandlestickChartProps {
  signal: SignalAnalysis;
}

export function CandlestickChart({ signal }: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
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
      height: 390,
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
  }, [signal]);

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h3 className="panel-title">
            Grafik {signal.instrument} · {signal.timeframe}
          </h3>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
            Sumber: {signal.data_source} · Update {signal.fetched_at_wib}
          </div>
        </div>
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
        </div>
      </div>
      <div className="chart-box" ref={containerRef} />
    </div>
  );
}
