import { useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  ColorType,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  AlertCircle,
  Award,
  BarChart3,
  Clock,
  FlaskConical,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { api, formatMoney, formatPrice, formatUsd } from '../services/api';
import type {
  AccountType,
  BacktestExitMode,
  BacktestResult,
  BenchmarkSummaryItem,
  GoldDeepBacktestResult,
  InstrumentInfo,
  TradingStyle,
} from '../types/trading';

interface SignalBacktestProps {
  instruments: InstrumentInfo[];
}

function EquityCurveChart({ result }: { result: BacktestResult }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || result.equity_curve.length < 2) return;

    const isPositive = result.metrics.net_profit_usd >= 0;
    const lineColor = isPositive ? '#22c985' : '#f25c5c';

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
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
      width: el.clientWidth,
      height: 270,
    });

    const area = chart.addSeries(AreaSeries, {
      lineColor,
      topColor: isPositive ? 'rgba(34, 201, 133, 0.28)' : 'rgba(242, 92, 92, 0.25)',
      bottomColor: 'rgba(18, 23, 33, 0.02)',
      lineWidth: 2,
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.01,
      },
    });

    const uniquePoints: { time: UTCTimestamp; value: number }[] = [];
    let lastTs = -1;
    for (const pt of result.equity_curve) {
      const ts = pt.time > lastTs ? pt.time : lastTs + 1;
      lastTs = ts;
      uniquePoints.push({ time: ts as UTCTimestamp, value: pt.balance });
    }
    area.setData(uniquePoints);

    area.createPriceLine({
      price: result.metrics.initial_balance,
      color: 'rgba(229, 184, 75, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: 'Modal Awal',
    });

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
  }, [result]);

  return <div ref={containerRef} style={{ width: '100%', height: 270 }} />;
}

export function SignalBacktest({ instruments }: SignalBacktestProps) {
  const [instrument, setInstrument] = useState('XAU/USD');
  const [style, setStyle] = useState<TradingStyle>('h1');
  const [exitMode, setExitMode] = useState<BacktestExitMode>('PARTIAL_BE');
  const [accountType, setAccountType] = useState<AccountType>('USD');
  const [initialBalance, setInitialBalance] = useState('1000');
  const [riskPercent, setRiskPercent] = useState('1');
  const [includeSpread, setIncludeSpread] = useState(true);
  const [useIntermarketFilter, setUseIntermarketFilter] = useState(true);
  const [avoidLowLiquidity, setAvoidLowLiquidity] = useState(true);

  const [result, setResult] = useState<BacktestResult | null>(null);
  const [benchmark, setBenchmark] = useState<BenchmarkSummaryItem[]>([]);
  const [goldDeep, setGoldDeep] = useState<GoldDeepBacktestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingBenchmark, setLoadingBenchmark] = useState(false);
  const [loadingGoldDeep, setLoadingGoldDeep] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSingleBacktest = async (
    targetInstrument = instrument,
    targetStyle = style,
    targetExit = exitMode,
    targetAcct = accountType,
    targetBal = initialBalance,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.runBacktest({
        instrument: targetInstrument,
        style: targetStyle,
        exit_mode: targetExit,
        account_type: targetAcct,
        initial_balance: Math.max(100, parseFloat(targetBal) || (targetAcct === 'USC' ? 5000 : 1000)),
        risk_percent: Math.min(10, Math.max(0.1, parseFloat(riskPercent) || 1)),
        include_spread: includeSpread,
        use_intermarket_filter: useIntermarketFilter,
        avoid_low_liquidity_session: avoidLowLiquidity,
        max_hold_bars: 48,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan uji coba sinyal.');
    } finally {
      setLoading(false);
    }
  };

  const runBenchmark = async () => {
    setLoadingBenchmark(true);
    setError(null);
    try {
      const list = await api.getBacktestBenchmark(
        style,
        exitMode,
        Math.max(100, parseFloat(initialBalance) || 1000),
        Math.min(10, Math.max(0.1, parseFloat(riskPercent) || 1)),
        includeSpread,
        useIntermarketFilter,
        avoidLowLiquidity,
      );
      setBenchmark(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan benchmark 5 instrumen.');
    } finally {
      setLoadingBenchmark(false);
    }
  };

  const runGoldDeep = async () => {
    setLoadingGoldDeep(true);
    setError(null);
    try {
      const deep = await api.getGoldDeepBacktest(
        Math.max(100, parseFloat(initialBalance) || 1000),
        Math.min(10, Math.max(0.1, parseFloat(riskPercent) || 1)),
        useIntermarketFilter,
        avoidLowLiquidity,
      );
      setGoldDeep(deep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menjalankan audit mendalam Gold XAU/USD.');
    } finally {
      setLoadingGoldDeep(false);
    }
  };

  useEffect(() => {
    void runSingleBacktest('XAU/USD', 'h1', 'PARTIAL_BE', 'USD', '1000');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const outcomeClass = (outcome: string) => {
    if (outcome === 'TP2' || outcome === 'TP1' || outcome === 'TP1_BE' || outcome === 'EXPIRED_PROFIT') {
      return 'HIT_TP1';
    }
    return 'HIT_SL';
  };

  const anyLoading = loading || loadingBenchmark || loadingGoldDeep;
  const activeAcct: AccountType = result?.account_type ?? accountType;
  const fmtAcct = (val: number) => formatMoney(val, activeAcct);
  const fmtSignedAcct = (val: number) => `${val >= 0 ? '+' : ''}${formatMoney(val, activeAcct)}`;

  return (
    <div className="signal-stack">
      {/* Control Panel */}
      <div className="panel panel-pad">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
            gap: 12,
            alignItems: 'end',
          }}
        >
          <div className="field-group">
            <label htmlFor="bt-instrument" className="field-label">
              Instrumen
            </label>
            <select
              id="bt-instrument"
              className="select-control"
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
            >
              {instruments.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.display_name}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="bt-style" className="field-label">
              Timeframe (M1 – W1)
            </label>
            <select
              id="bt-style"
              className="select-control"
              value={style}
              onChange={(e) => setStyle(e.target.value as TradingStyle)}
            >
              <option value="m1">M1 — Ultra Scalp (5 Hari)</option>
              <option value="m5">M5 — Scalp Cepat (1 Bulan)</option>
              <option value="m15">M15 — Scalping (1 Bulan)</option>
              <option value="m30">M30 — Intraday Cepat (60 Hari)</option>
              <option value="h1">H1 — Intraday (3 Bulan)</option>
              <option value="h4">H4 — Swing Pendek (1 Tahun)</option>
              <option value="d1">D1 — Swing (2 Tahun)</option>
              <option value="w1">W1 — Mingguan / Makro (10 Tahun)</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="bt-exit" className="field-label">
              Skenario Exit
            </label>
            <select
              id="bt-exit"
              className="select-control"
              value={exitMode}
              onChange={(e) => setExitMode(e.target.value as BacktestExitMode)}
            >
              <option value="PARTIAL_BE">Partial 50% TP1 + BE ke TP2</option>
              <option value="TP1_CONSERVATIVE">Target TP1 Konservatif</option>
              <option value="TP2_FULL">Target Penuh TP2</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="bt-acct" className="field-label">
              Tipe Akun
            </label>
            <select
              id="bt-acct"
              className="select-control"
              value={accountType}
              onChange={(e) => {
                const next = e.target.value as AccountType;
                setAccountType(next);
                setInitialBalance(next === 'USC' ? '5000' : '1000');
              }}
            >
              <option value="USD">USD Standar (USD)</option>
              <option value="USC">USD Cent (USC)</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="bt-balance" className="field-label">
              <span>Modal ({accountType})</span>
              {accountType === 'USC' && (
                <span className="mono" style={{ color: 'var(--gold-primary)', fontWeight: 500 }}>
                  = {formatUsd((parseFloat(initialBalance) || 0) / 100)}
                </span>
              )}
            </label>
            <input
              id="bt-balance"
              type="number"
              min="100"
              step={accountType === 'USC' ? '500' : '100'}
              className="input-control mono"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="bt-risk" className="field-label">
              Risiko / Trade (%)
            </label>
            <input
              id="bt-risk"
              type="number"
              min="0.25"
              max="5"
              step="0.25"
              className="input-control mono"
              value={riskPercent}
              onChange={(e) => setRiskPercent(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={useIntermarketFilter}
                onChange={(e) => setUseIntermarketFilter(e.target.checked)}
              />
              <span>
                Aktifkan <strong>Filter Intermarket (DXY, US10Y, Silver, ETH)</strong> & Guard Anti-Counter-Trend/Overextension
              </span>
            </label>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={avoidLowLiquidity}
                  onChange={(e) => setAvoidLowLiquidity(e.target.checked)}
                />
                <span>Hindari sesi tipis (01.00–06.59 WIB)</span>
              </label>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={includeSpread}
                  onChange={(e) => setIncludeSpread(e.target.checked)}
                />
                <span>Spread realistis + worst-case SL</span>
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              id="btn-run-backtest"
              type="button"
              className="btn btn-primary"
              disabled={anyLoading}
              onClick={() => void runSingleBacktest(instrument, style, exitMode)}
            >
              {loading ? (
                <>
                  <Loader2 size={15} className="spinner" />
                  <span>Menguji...</span>
                </>
              ) : (
                <>
                  <FlaskConical size={15} />
                  <span>Jalankan Uji Coba</span>
                </>
              )}
            </button>

            <button
              id="btn-gold-deep"
              type="button"
              className="btn btn-secondary"
              style={{ borderColor: 'rgba(229, 184, 75, 0.45)', color: 'var(--gold-primary)' }}
              disabled={anyLoading}
              onClick={() => void runGoldDeep()}
            >
              {loadingGoldDeep ? (
                <>
                  <Loader2 size={15} className="spinner" />
                  <span>Mengaudit XAU/USD...</span>
                </>
              ) : (
                <>
                  <Award size={15} />
                  <span>Audit Mendalam Gold (XAU/USD)</span>
                </>
              )}
            </button>

            <button
              id="btn-run-benchmark"
              type="button"
              className="btn btn-secondary"
              disabled={anyLoading}
              onClick={() => void runBenchmark()}
            >
              {loadingBenchmark ? (
                <>
                  <Loader2 size={15} className="spinner" />
                  <span>Memindai 5 Instrumen...</span>
                </>
              ) : (
                <>
                  <BarChart3 size={15} />
                  <span>Benchmark 5 Instrumen</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Gold XAU/USD Deep Audit Panel */}
      {goldDeep && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title" style={{ color: 'var(--gold-primary)' }}>
                Audit Mendalam Gold (XAU/USD) — Matriks M5 hingga W1
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Modal {formatUsd(goldDeep.initial_balance)} · Risiko {goldDeep.risk_percent}%/trade · Spread standar 2,5 pip · Klik baris mana pun untuk membuka Kurva Ekuitas & Log Trade-nya.
              </div>
            </div>
          </div>
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Timeframe</th>
                  <th>Mode Exit</th>
                  <th>Periode</th>
                  <th>Trade</th>
                  <th>Win Rate</th>
                  <th>Profit Factor</th>
                  <th>Expectancy (R)</th>
                  <th>Net Profit</th>
                  <th>Max DD</th>
                  <th>Loss Streak</th>
                </tr>
              </thead>
              <tbody>
                {goldDeep.matrix.map((row) => (
                  <tr
                    key={`${row.style}-${row.exit_mode}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setInstrument('XAU/USD');
                      setStyle(row.style);
                      setExitMode(row.exit_mode);
                      void runSingleBacktest('XAU/USD', row.style, row.exit_mode);
                    }}
                  >
                    <td style={{ fontWeight: 600 }}>
                      {row.style.toUpperCase()} ({row.timeframe})
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {row.exit_mode}
                    </td>
                    <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {row.period_start_wib.split(',')[0]} → {row.period_end_wib.split(',')[0]}
                    </td>
                    <td className="mono">{row.total_trades}</td>
                    <td className="mono">{row.win_rate.toFixed(1)}%</td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {row.profit_factor ?? '—'}
                    </td>
                    <td
                      className="mono"
                      style={{ color: row.expectancy_r >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}
                    >
                      {row.expectancy_r >= 0 ? '+' : ''}
                      {row.expectancy_r.toFixed(3)}R
                    </td>
                    <td
                      className="mono"
                      style={{
                        fontWeight: 600,
                        color: row.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                      }}
                    >
                      {row.net_profit_usd >= 0 ? '+' : ''}
                      {formatUsd(row.net_profit_usd)} ({row.net_profit_percent >= 0 ? '+' : ''}
                      {row.net_profit_percent}%)
                    </td>
                    <td className="mono" style={{ color: 'var(--bear-text)' }}>
                      -{row.max_drawdown_percent.toFixed(2)}%
                    </td>
                    <td className="mono">{row.max_consecutive_losses}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 16,
              padding: 18,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <h4 className="panel-title" style={{ fontSize: 13.5, marginBottom: 10 }}>
                Uji Sensitivitas Spread Broker Gold (Intraday H1)
              </h4>
              <div className="confluence-list">
                {goldDeep.spread_sensitivity_intraday.map((sp) => (
                  <div key={sp.label} className="confluence-row">
                    <div className="confluence-top">
                      <span className="confluence-factor">{sp.label}</span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--gold-primary)' }}>
                        {sp.spread_pips} pip (${sp.spread_usd_per_oz.toFixed(2)})
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginTop: 4,
                      }}
                    >
                      <span>PF: <strong className="mono">{sp.profit_factor ?? '—'}</strong></span>
                      <span>Exp: <strong className="mono">{sp.expectancy_r >= 0 ? '+' : ''}{sp.expectancy_r.toFixed(3)}R</strong></span>
                      <span style={{ color: sp.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}>
                        <strong className="mono">
                          {sp.net_profit_usd >= 0 ? '+' : ''}
                          {formatUsd(sp.net_profit_usd)}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="panel-title" style={{ fontSize: 13.5, marginBottom: 10 }}>
                Sesi Terbaik Gold Scalping (M15 · WIB)
              </h4>
              <div className="confluence-list">
                {goldDeep.scalping_sessions.map((s) => (
                  <div key={s.session_name} className="confluence-row">
                    <div className="confluence-top">
                      <span className="confluence-factor">
                        {s.session_name}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({s.hours_wib})</span>
                      </span>
                      <span className="mono" style={{ fontSize: 12 }}>
                        {s.trades} trade
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginTop: 4,
                      }}
                    >
                      <span>WR: <strong className="mono">{s.win_rate}%</strong></span>
                      <span>PF: <strong className="mono">{s.profit_factor ?? '—'}</strong></span>
                      <span style={{ color: s.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}>
                        <strong className="mono">
                          {s.net_profit_usd >= 0 ? '+' : ''}
                          {formatUsd(s.net_profit_usd)}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5-Instrument Benchmark Table */}
      {benchmark.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Benchmark 5 Instrumen Utama ({style.toUpperCase()} · {exitMode})</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Klik baris instrumen untuk membuka grafik Equity Curve & log trade lengkapnya.
              </div>
            </div>
          </div>
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Instrumen</th>
                  <th>Periode Uji</th>
                  <th>Total Trade</th>
                  <th>Win Rate</th>
                  <th>Profit Factor</th>
                  <th>Expectancy (R)</th>
                  <th>Net Profit</th>
                  <th>Max DD</th>
                  <th>Loss Streak</th>
                </tr>
              </thead>
              <tbody>
                {benchmark.map((row) => (
                  <tr
                    key={row.instrument}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setInstrument(row.instrument);
                      void runSingleBacktest(row.instrument, style, exitMode);
                    }}
                  >
                    <td style={{ fontWeight: 600 }}>{row.display_name}</td>
                    <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {row.period_start_wib.split(',')[0]} → {row.period_end_wib.split(',')[0]}
                    </td>
                    <td className="mono">{row.total_trades}</td>
                    <td className="mono">{row.win_rate.toFixed(1)}%</td>
                    <td className="mono">{row.profit_factor ?? '—'}</td>
                    <td
                      className="mono"
                      style={{ color: row.expectancy_r >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}
                    >
                      {row.expectancy_r >= 0 ? '+' : ''}
                      {row.expectancy_r.toFixed(3)}R
                    </td>
                    <td
                      className="mono"
                      style={{
                        fontWeight: 600,
                        color: row.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                      }}
                    >
                      {row.net_profit_usd >= 0 ? '+' : ''}
                      {formatUsd(row.net_profit_usd)} ({row.net_profit_percent >= 0 ? '+' : ''}
                      {row.net_profit_percent}%)
                    </td>
                    <td className="mono" style={{ color: 'var(--bear-text)' }}>
                      -{row.max_drawdown_percent.toFixed(2)}%
                    </td>
                    <td className="mono">{row.max_consecutive_losses}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Single-Instrument Detailed Results */}
      {loading && !result ? (
        <div className="panel empty-state">
          <Loader2 size={28} className="spinner" style={{ color: 'var(--gold-primary)' }} />
          <p style={{ marginTop: 12 }}>
            Menjalankan simulasi walk-forward tanpa look-ahead bias pada data historis...
          </p>
        </div>
      ) : result ? (
        <>
          {/* Summary KPI Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: 12,
            }}
          >
            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Net Profit ({activeAcct})</div>
              <div
                className="metric-val"
                style={{
                  fontSize: 20,
                  color: result.metrics.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                }}
              >
                {fmtSignedAcct(result.metrics.net_profit_usd)}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                {result.metrics.net_profit_percent >= 0 ? '+' : ''}
                {result.metrics.net_profit_percent}% · Saldo akhir {fmtAcct(result.metrics.final_balance)}
                {activeAcct === 'USC' && ` (${formatUsd(result.metrics.final_balance / 100)})`}
              </div>
            </div>

            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Win Rate</div>
              <div className="metric-val" style={{ fontSize: 20 }}>
                {result.metrics.win_rate.toFixed(1)}%
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                {result.metrics.winning_trades} profit / {result.metrics.total_trades} trade selesai
              </div>
            </div>

            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Profit Factor</div>
              <div
                className="metric-val"
                style={{
                  fontSize: 20,
                  color:
                    (result.metrics.profit_factor ?? 0) >= 1.2
                      ? 'var(--bull-text)'
                      : (result.metrics.profit_factor ?? 0) >= 1.0
                        ? 'var(--gold-primary)'
                        : 'var(--bear-text)',
                }}
              >
                {result.metrics.profit_factor !== null ? result.metrics.profit_factor.toFixed(2) : '—'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Target sehat umumnya ≥ 1,30
              </div>
            </div>

            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Expectancy per Trade</div>
              <div
                className="metric-val"
                style={{
                  fontSize: 20,
                  color: result.metrics.expectancy_r >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                }}
              >
                {result.metrics.expectancy_r >= 0 ? '+' : ''}
                {result.metrics.expectancy_r.toFixed(3)}R
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Rata-rata {fmtSignedAcct(result.metrics.expectancy_usd)} / trade
              </div>
            </div>

            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Max Drawdown</div>
              <div className="metric-val" style={{ fontSize: 20, color: 'var(--bear-text)' }}>
                -{result.metrics.max_drawdown_percent.toFixed(2)}%
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                -{fmtAcct(result.metrics.max_drawdown_usd)} dari puncak saldo
              </div>
            </div>

            <div className="panel panel-pad" style={{ padding: 14 }}>
              <div className="metric-label">Max Rugi Beruntun</div>
              <div className="metric-val" style={{ fontSize: 20 }}>
                {result.metrics.max_consecutive_losses}x
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Filter WAIT: {result.metrics.wait_percent}% dari {result.metrics.total_bars_tested} bar
              </div>
            </div>
          </div>

          {/* Equity Curve + Breakdowns */}
          <div className="signal-layout">
            <div className="signal-stack">
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">
                      Kurva Ekuitas ({activeAcct}) · {result.display_name} ({result.timeframe} · {result.exit_mode})
                    </h3>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      Periode: {result.period_start_wib} → {result.period_end_wib} · Spread: {result.spread_pips_used} pip
                    </div>
                  </div>
                  <span className="no-bot-badge" style={{ padding: '4px 10px', fontSize: 11 }}>
                    <ShieldCheck size={13} style={{ color: 'var(--gold-primary)' }} />
                    Simulasi Historis (Bukan Bot)
                  </span>
                </div>
                <div style={{ padding: '8px 12px 12px' }}>
                  {result.equity_curve.length >= 2 ? (
                    <EquityCurveChart result={result} />
                  ) : (
                    <div className="empty-state">Tidak cukup trade untuk menggambar kurva ekuitas.</div>
                  )}
                </div>
              </div>

              {/* WIB Session Breakdown */}
              {result.session_buckets.length > 0 &&
                ['m1', 'm5', 'm15', 'm30', 'h1'].includes(result.style) && (
                <div className="panel panel-pad">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <Clock size={15} style={{ color: 'var(--gold-primary)' }} />
                    <h3 className="panel-title">Performa Berdasarkan Sesi Pasar WIB</h3>
                  </div>
                  <div className="metric-grid">
                    {result.session_buckets.map((s) => (
                      <div key={s.session_name} className="metric-box">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600, fontSize: 12.5 }}>{s.session_name}</span>
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {s.trades} trade
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.hours_wib}</div>
                        <div
                          className="mono"
                          style={{
                            marginTop: 6,
                            fontSize: 15,
                            fontWeight: 700,
                            color: s.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                          }}
                        >
                          {fmtSignedAcct(s.net_profit_usd)}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                          WR {s.win_rate}% · PF {s.profit_factor ?? '—'} · Avg {s.avg_r >= 0 ? '+' : ''}
                          {s.avg_r}R
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="signal-stack">
              {/* BUY vs SELL Breakdown */}
              {result.direction_buckets.length > 0 && (
                <div className="panel panel-pad">
                  <h3 className="panel-title" style={{ marginBottom: 12 }}>
                    Performa Arah BUY vs SELL
                  </h3>
                  <div className="confluence-list">
                    {result.direction_buckets.map((d) => (
                      <div key={d.direction} className="confluence-row">
                        <div className="confluence-top">
                          <span className={`dir-badge ${d.direction}`}>{d.direction}</span>
                          <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                            {d.trades} trade · PF {d.profit_factor ?? '—'}
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                            marginTop: 6,
                          }}
                        >
                          <span>WR: <strong className="mono">{d.win_rate}%</strong></span>
                          <span>
                            Avg R:{' '}
                            <strong
                              className="mono"
                              style={{ color: d.avg_r >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}
                            >
                              {d.avg_r >= 0 ? '+' : ''}
                              {d.avg_r}R
                            </strong>
                          </span>
                          <span>
                            P/L:{' '}
                            <strong
                              className="mono"
                              style={{
                                color: d.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                              }}
                            >
                              {fmtSignedAcct(d.net_profit_usd)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Confidence Audit */}
              <div className="panel panel-pad">
                <h3 className="panel-title" style={{ marginBottom: 12 }}>
                  Audit Kualitas Skor Confidence
                </h3>
                <div className="confluence-list">
                  {result.confidence_buckets.map((bucket) => (
                    <div key={bucket.label} className="confluence-row">
                      <div className="confluence-top">
                        <span className="confluence-factor">{bucket.label}</span>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                          {bucket.trades} trade
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          marginTop: 6,
                        }}
                      >
                        <span>
                          Win Rate: <strong className="mono">{bucket.win_rate}%</strong>
                        </span>
                        <span>
                          Avg R:{' '}
                          <strong
                            className="mono"
                            style={{
                              color: bucket.avg_r >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                            }}
                          >
                            {bucket.avg_r >= 0 ? '+' : ''}
                            {bucket.avg_r}R
                          </strong>
                        </span>
                        <span>
                          P/L:{' '}
                          <strong
                            className="mono"
                            style={{
                              color:
                                bucket.net_profit_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                            }}
                          >
                            {fmtSignedAcct(bucket.net_profit_usd)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    marginTop: 14,
                    padding: 12,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-elevated)',
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div>
                    • Rata-rata Win: <strong className="mono">+{result.metrics.avg_win_r}R</strong> · Rata-rata Loss:{' '}
                    <strong className="mono">{result.metrics.avg_loss_r}R</strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    • Rata-rata durasi posisi: <strong className="mono">{result.metrics.avg_hold_bars} bar</strong> ({result.timeframe})
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Trade Log */}
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">Log Detail Trade Historis ({result.trades.length} trade)</h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Menampilkan urutan kronologis setiap posisi uji coba lengkap dengan Pips bersih setelah spread.
                </div>
              </div>
            </div>
            {result.trades.length === 0 ? (
              <div className="empty-state">Tidak ada sinyal entry yang terpicu pada periode ini.</div>
            ) : (
              <div className="history-table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Entry (WIB)</th>
                      <th>Arah</th>
                      <th>Conf</th>
                      <th>Entry</th>
                      <th>SL</th>
                      <th>Exit</th>
                      <th>Hasil</th>
                      <th>Net Pip</th>
                      <th>R</th>
                      <th>P/L ({activeAcct})</th>
                      <th>Saldo ({activeAcct})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t) => (
                      <tr key={t.trade_no}>
                        <td className="mono" style={{ color: 'var(--text-muted)' }}>
                          {t.trade_no}
                        </td>
                        <td>
                          <div className="mono" style={{ fontSize: 11.5 }}>
                            {t.entry_time_wib}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            Hold {t.hold_bars} bar
                          </div>
                        </td>
                        <td>
                          <span className={`dir-badge ${t.direction}`}>{t.direction}</span>
                        </td>
                        <td className="mono">{t.confidence}%</td>
                        <td className="mono">{formatPrice(t.entry_price, result.decimals)}</td>
                        <td className="mono" style={{ color: 'var(--bear-text)' }}>
                          {formatPrice(t.stop_loss, result.decimals)}
                        </td>
                        <td className="mono">{formatPrice(t.exit_price, result.decimals)}</td>
                        <td>
                          <span className={`status-pill ${outcomeClass(t.outcome)}`}>
                            {t.outcome}
                          </span>
                        </td>
                        <td
                          className="mono"
                          style={{ color: t.net_pips >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}
                        >
                          {t.net_pips >= 0 ? '+' : ''}
                          {t.net_pips}
                        </td>
                        <td
                          className="mono"
                          style={{ color: t.r_multiple >= 0 ? 'var(--bull-text)' : 'var(--bear-text)' }}
                        >
                          {t.r_multiple >= 0 ? '+' : ''}
                          {t.r_multiple}R
                        </td>
                        <td
                          className="mono"
                          style={{
                            fontWeight: 600,
                            color: t.pnl_usd >= 0 ? 'var(--bull-text)' : 'var(--bear-text)',
                          }}
                        >
                          {fmtSignedAcct(t.pnl_usd)}
                        </td>
                        <td className="mono">{fmtAcct(t.balance_after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
