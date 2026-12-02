import { useEffect, useRef } from 'react';

export const TRADINGVIEW_SYMBOL_MAP: Record<string, string> = {
  'XAU/USD': 'OANDA:XAUUSD',
  'XAG/USD': 'OANDA:XAGUSD',
  'EUR/USD': 'OANDA:EURUSD',
  'GBP/USD': 'OANDA:GBPUSD',
  'USD/JPY': 'OANDA:USDJPY',
  'AUD/USD': 'OANDA:AUDUSD',
  'NZD/USD': 'OANDA:NZDUSD',
  'USD/CHF': 'OANDA:USDCHF',
  'USD/CAD': 'OANDA:USDCAD',
  'BTC/USD': 'KRAKEN:BTCUSD',
  'ETH/USD': 'KRAKEN:ETHUSD',
};

const TRADINGVIEW_INTERVAL_MAP: Record<string, string> = {
  m1: '1',
  M1: '1',
  m5: '5',
  M5: '5',
  m15: '15',
  M15: '15',
  scalping: '15',
  m30: '30',
  M30: '30',
  h1: '60',
  H1: '60',
  intraday: '60',
  h4: '240',
  H4: '240',
  d1: 'D',
  D1: 'D',
  swing: 'D',
  w1: 'W',
  W1: 'W',
  w: 'W',
};

export function getTradingViewSymbol(instrument: string): string {
  return TRADINGVIEW_SYMBOL_MAP[instrument] ?? `OANDA:${instrument.replace('/', '')}`;
}

export function getTradingViewInterval(styleOrTimeframe: string): string {
  return TRADINGVIEW_INTERVAL_MAP[styleOrTimeframe] ?? '60';
}

export function getTradingViewExternalUrl(instrument: string, styleOrTimeframe: string): string {
  const symbol = encodeURIComponent(getTradingViewSymbol(instrument));
  const interval = encodeURIComponent(getTradingViewInterval(styleOrTimeframe));
  return `https://www.tradingview.com/chart/?symbol=${symbol}&interval=${interval}`;
}

interface TradingViewChartProps {
  instrument: string;
  style: string;
  timeframe: string;
  expanded?: boolean;
}

export function TradingViewChart({
  instrument,
  style,
  timeframe,
  expanded = false,
}: TradingViewChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const symbol = getTradingViewSymbol(instrument);
  const interval = getTradingViewInterval(timeframe || style);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';

    const widgetHost = document.createElement('div');
    widgetHost.className = 'tradingview-widget-container__widget';
    widgetHost.style.height = '100%';
    widgetHost.style.width = '100%';
    container.appendChild(widgetHost);

    const script = document.createElement('script');
    script.src =
      'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      interval,
      timezone: 'Asia/Jakarta',
      theme: 'dark',
      style: '1',
      locale: 'id',
      backgroundColor: '#121721',
      gridColor: 'rgba(255, 255, 255, 0.05)',
      allow_symbol_change: true,
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      calendar: false,
      save_image: true,
      studies: ['STD;EMA'],
      support_host: 'https://www.tradingview.com',
    });

    container.appendChild(script);

    return () => {
      container.innerHTML = '';
    };
  }, [symbol, interval]);

  return (
    <div
      className={`tv-chart-shell ${expanded ? 'expanded' : ''}`}
      aria-label={`Grafik TradingView ${symbol} timeframe ${timeframe}`}
    >
      <div
        ref={containerRef}
        className="tradingview-widget-container"
        style={{ height: '100%', width: '100%' }}
      />
    </div>
  );
}
