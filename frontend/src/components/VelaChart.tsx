import { useEffect, useRef } from 'react';
import { registerLocale } from '@luxalgo/vela/plugin';
import idLocale from '@luxalgo/vela/locales/id';
import { VelaWorkspace } from '@luxalgo/vela/workspace';
import type { SignalAnalysis } from '../types/trading';

let localeRegistered = false;
function ensureIndonesianLocale() {
  if (!localeRegistered) {
    registerLocale(idLocale);
    localeRegistered = true;
  }
}

const VELA_TIMEFRAME_MAP: Record<string, string> = {
  m1: '1m',
  M1: '1m',
  m5: '5m',
  M5: '5m',
  m15: '15m',
  M15: '15m',
  scalping: '15m',
  m30: '30m',
  M30: '30m',
  h1: '1h',
  H1: '1h',
  intraday: '1h',
  h4: '4h',
  H4: '4h',
  d1: '1d',
  D1: '1d',
  swing: '1d',
  w1: '1w',
  W1: '1w',
  w: '1w',
};

function toVelaTimeframe(styleOrTf: string): string {
  return VELA_TIMEFRAME_MAP[styleOrTf] ?? '1h';
}

interface VelaChartProps {
  signal: SignalAnalysis;
  showSignalLevels: boolean;
  expanded?: boolean;
}

function addSignalLevelDrawings(
  ws: VelaWorkspace,
  signal: SignalAnalysis,
  anchorTimeMs: number,
): string[] {
  const chart = ws.chart;
  if (!chart) return [];

  const addedIds: string[] = [];
  const fmt = (p: number) => p.toFixed(signal.decimals);

  const levels: Array<{
    price: number | null;
    label: string;
    color: string;
    width: number;
    lineStyle: 'solid' | 'dashed' | 'dotted';
    side: 'above' | 'below';
  }> = [
    {
      price: signal.entry,
      label: `ENTRY ${signal.direction} (${signal.entry !== null ? fmt(signal.entry) : ''})`,
      color: '#60a5fa',
      width: 2,
      lineStyle: 'solid',
      side: 'above',
    },
    {
      price: signal.stop_loss,
      label: `STOP LOSS (${signal.stop_loss !== null ? fmt(signal.stop_loss) : ''})`,
      color: '#f25c5c',
      width: 2,
      lineStyle: 'dashed',
      side: 'below',
    },
    {
      price: signal.take_profit_1,
      label: `TP 1 (${signal.take_profit_1 !== null ? fmt(signal.take_profit_1) : ''})`,
      color: '#22c985',
      width: 1.5,
      lineStyle: 'dashed',
      side: 'above',
    },
    {
      price: signal.take_profit_2,
      label: `TP 2 (${signal.take_profit_2 !== null ? fmt(signal.take_profit_2) : ''})`,
      color: '#10b981',
      width: 2,
      lineStyle: 'solid',
      side: 'above',
    },
    {
      price: signal.structure.nearest_support,
      label: `Support (${
        signal.structure.nearest_support !== null ? fmt(signal.structure.nearest_support) : ''
      })`,
      color: '#22c985',
      width: 1,
      lineStyle: 'dotted',
      side: 'below',
    },
    {
      price: signal.structure.nearest_resistance,
      label: `Resistance (${
        signal.structure.nearest_resistance !== null
          ? fmt(signal.structure.nearest_resistance)
          : ''
      })`,
      color: '#f25c5c',
      width: 1,
      lineStyle: 'dotted',
      side: 'above',
    },
  ];

  for (const lvl of levels) {
    if (lvl.price === null || !Number.isFinite(lvl.price)) continue;
    const drawing = chart.drawings.add('hline', {
      paneId: 'price',
      anchors: [{ time: anchorTimeMs, price: lvl.price }],
      style: {
        lineColor: lvl.color,
        lineWidth: lvl.width,
        lineStyle: lvl.lineStyle,
      },
      text: {
        value: lvl.label,
        color: lvl.color,
        size: 'small',
        hAlign: 'right',
        vAlign: 'top',
        bold: lvl.lineStyle !== 'dotted',
        place: 'end',
        side: lvl.side,
      },
    });
    if (drawing?.id) {
      addedIds.push(drawing.id);
    }
  }

  return addedIds;
}

export function VelaChart({ signal, showSignalLevels, expanded = false }: VelaChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<VelaWorkspace | null>(null);
  const signalDrawingIdsRef = useRef<string[]>([]);
  const lastBarTimeMsRef = useRef<number>(0);
  const readyRef = useRef<boolean>(false);
  const showLevelsRef = useRef<boolean>(showSignalLevels);

  showLevelsRef.current = showSignalLevels;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || signal.candles.length === 0) return;

    ensureIndonesianLocale();

    let cancelled = false;
    readyRef.current = false;
    signalDrawingIdsRef.current = [];
    el.innerHTML = '';

    // Convert Unix seconds -> epoch ms, sorted & deduplicated
    const seen = new Set<number>();
    const bars = signal.candles
      .map((c) => ({
        time: c.time > 1e12 ? c.time : c.time * 1000,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume ?? 0,
      }))
      .sort((a, b) => a.time - b.time)
      .filter((b) => {
        if (seen.has(b.time)) return false;
        seen.add(b.time);
        return true;
      });

    if (bars.length === 0) return;
    lastBarTimeMsRef.current = bars[bars.length - 1].time;
    const hasVolume = bars.some((b) => b.volume > 0);

    const ws = new VelaWorkspace(el, {
      layout: false,
      symbol: signal.instrument,
      timeframe: toVelaTimeframe(signal.timeframe || signal.style),
      data: bars,
      theme: 'dark',
      locale: 'id',
      timezone: 'Asia/Jakarta',
      upColor: '#22c985',
      downColor: '#f25c5c',
      volume: hasVolume,
      drawingToolbar: true,
      statusline: true,
      watermark: true,
      bottombar: true,
      autofocus: false,
      symbolMenuFromKey: false,
      persist: false,
      topbar: {
        left: ['style', 'indicators'],
        right: ['undo-redo', 'panels', 'screenshot', 'fullscreen'],
      },
    });

    workspaceRef.current = ws;

    const initChart = async () => {
      try {
        await ws.chart.ready();
        if (cancelled) return;

        readyRef.current = true;

        // Add native EMA 20 (gold) + EMA 50 (blue) matching SignalCerdas methodology
        ws.chart.addNativeIndicator('moving-average', {
          inputs: {
            maType: 'EMA',
            length: 20,
            color: '#e5b84b',
            showMa2: true,
            ma2Type: 'EMA',
            ma2Length: 50,
            ma2Color: '#60a5fa',
          },
        });

        if (showLevelsRef.current) {
          signalDrawingIdsRef.current = addSignalLevelDrawings(
            ws,
            signal,
            lastBarTimeMsRef.current,
          );
        }
      } catch {
        // Ignore teardown race errors if unmounted mid-init
      }
    };

    void initChart();

    return () => {
      cancelled = true;
      readyRef.current = false;
      signalDrawingIdsRef.current = [];
      workspaceRef.current = null;
      try {
        ws.destroy();
      } catch {
        // Ignore cleanup errors
      }
      el.innerHTML = '';
    };
  }, [signal]);

  // Toggle only AI signal lines without rebuilding chart or wiping user drawings
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws || !readyRef.current || !ws.chart) return;

    if (signalDrawingIdsRef.current.length > 0) {
      ws.chart.drawings.removeMany(signalDrawingIdsRef.current);
      signalDrawingIdsRef.current = [];
    }

    if (showSignalLevels && lastBarTimeMsRef.current > 0) {
      signalDrawingIdsRef.current = addSignalLevelDrawings(
        ws,
        signal,
        lastBarTimeMsRef.current,
      );
    }
  }, [showSignalLevels, signal]);

  return (
    <div
      className={`vela-chart-shell ${expanded ? 'expanded' : ''}`}
      aria-label={`Grafik Vela by LuxAlgo ${signal.instrument} timeframe ${signal.timeframe}`}
    >
      <div ref={containerRef} className="vela-chart-host" />
    </div>
  );
}

export default VelaChart;
