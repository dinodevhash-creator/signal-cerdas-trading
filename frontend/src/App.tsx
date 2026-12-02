import { useEffect, useState } from 'react';
import {
  Activity,
  Calculator,
  CalendarClock,
  FlaskConical,
  History,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { DailySignals } from './components/DailySignals';
import { SessionClock, useMarketClock } from './components/SessionClock';
import { SignalAnalyzer } from './components/SignalAnalyzer';
import { SignalBacktest } from './components/SignalBacktest';
import { SignalHistory } from './components/SignalHistory';
import { TradingCalculator } from './components/TradingCalculator';
import { api } from './services/api';
import type {
  CalculatorPrefill,
  InstrumentInfo,
  SignalAnalysis,
} from './types/trading';

type MainSection = 'signal' | 'calculator';
type SignalSubTab = 'analyze' | 'daily' | 'history' | 'backtest';

const FALLBACK_INSTRUMENTS: InstrumentInfo[] = [
  {
    id: 'XAU/USD',
    display_name: 'XAU/USD (Emas)',
    category: 'Komoditas',
    pip_size: 0.1,
    decimals: 2,
    contract_size: 100,
    description: 'Emas vs Dolar AS',
    data_note: '',
  },
  {
    id: 'EUR/USD',
    display_name: 'EUR/USD',
    category: 'Forex',
    pip_size: 0.0001,
    decimals: 5,
    contract_size: 100000,
    description: 'Euro vs Dolar AS',
    data_note: '',
  },
  {
    id: 'GBP/USD',
    display_name: 'GBP/USD',
    category: 'Forex',
    pip_size: 0.0001,
    decimals: 5,
    contract_size: 100000,
    description: 'Poundsterling vs Dolar AS',
    data_note: '',
  },
  {
    id: 'USD/JPY',
    display_name: 'USD/JPY',
    category: 'Forex',
    pip_size: 0.01,
    decimals: 3,
    contract_size: 100000,
    description: 'Dolar AS vs Yen Jepang',
    data_note: '',
  },
  {
    id: 'BTC/USD',
    display_name: 'BTC/USD (Bitcoin)',
    category: 'Crypto',
    pip_size: 1,
    decimals: 2,
    contract_size: 1,
    description: 'Bitcoin vs Dolar AS',
    data_note: '',
  },
];

export default function App() {
  const clock = useMarketClock();
  const [section, setSection] = useState<MainSection>('signal');
  const [signalTab, setSignalTab] = useState<SignalSubTab>('analyze');
  const [instruments, setInstruments] = useState<InstrumentInfo[]>(FALLBACK_INSTRUMENTS);
  const [activeSignal, setActiveSignal] = useState<SignalAnalysis | null>(null);
  const [calcPrefill, setCalcPrefill] = useState<CalculatorPrefill | null>(null);

  useEffect(() => {
    api
      .getInstruments()
      .then((list) => {
        if (list.length > 0) setInstruments(list);
      })
      .catch(() => {
        // Keep fallback list if offline briefly
      });
  }, []);

  const handleSendToCalculator = (prefill: CalculatorPrefill) => {
    setCalcPrefill(prefill);
    setSection('calculator');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSignalDetail = (signal: SignalAnalysis) => {
    setActiveSignal(signal);
    setSection('signal');
    setSignalTab('analyze');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSessionSummary = clock.isWeekendClosed
    ? 'Pasar Forex Tutup'
    : clock.activeNames.length > 0
      ? `Sesi ${clock.activeNames.join(' + ')}`
      : 'Menunggu Sesi';

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <TrendingUp size={19} />
            </div>
            <div className="brand-text">
              <span className="brand-name">
                Signal<span>Cerdas</span>
              </span>
              <span className="brand-sub">Analisa Trading Signal · Manual Only</span>
            </div>
          </div>

          <nav className="primary-nav" aria-label="Navigasi Utama">
            <button
              id="nav-signal"
              type="button"
              className={`nav-btn ${section === 'signal' ? 'active' : ''}`}
              onClick={() => setSection('signal')}
            >
              <Activity size={15} />
              <span>Signal AI</span>
            </button>
            <button
              id="nav-calculator"
              type="button"
              className={`nav-btn ${section === 'calculator' ? 'active' : ''}`}
              onClick={() => setSection('calculator')}
            >
              <Calculator size={15} />
              <span>Kalkulator Trading</span>
            </button>
          </nav>

          <div className="header-clock">
            <span
              className="clock-dot"
              style={{
                background: clock.isWeekendClosed ? 'var(--text-muted)' : 'var(--bull-text)',
              }}
            />
            <span className="clock-time">{clock.timeWib}</span>
            <span className="clock-session">{activeSessionSummary}</span>
          </div>
        </div>
      </header>

      <SessionClock clock={clock} />

      <main className="main-content">
        <div className="container">
          <div className="page-header">
            <div>
              <h1 className="page-title">
                {section === 'signal'
                  ? 'Analisa Trading Signal'
                  : 'Kalkulator Ukuran Lot & Risiko'}
              </h1>
              <p className="page-subtitle">
                {section === 'signal'
                  ? 'Hitung dulu, analisa dulu, baru entry. Seluruh level Entry, Stop Loss, dan Take Profit dihitung deterministik dari data candle dan struktur market.'
                  : 'Tentukan ukuran lot yang disiplin sesuai saldo akun, batas risiko per transaksi, dan jarak Stop Loss sebelum membuka posisi manual.'}
              </p>
            </div>
            <div className="no-bot-badge">
              <ShieldCheck size={15} style={{ color: 'var(--gold-primary)' }} />
              <span>Khusus Analisa · Tanpa Bot / EA Otomatis</span>
            </div>
          </div>

          {section === 'signal' ? (
            <>
              <div className="subtabs" role="tablist" aria-label="Menu Signal AI">
                <button
                  id="subtab-analyze"
                  type="button"
                  role="tab"
                  aria-selected={signalTab === 'analyze'}
                  className={`subtab-btn ${signalTab === 'analyze' ? 'active' : ''}`}
                  onClick={() => setSignalTab('analyze')}
                >
                  <Sparkles size={14} />
                  <span>Analisa Sendiri</span>
                </button>
                <button
                  id="subtab-daily"
                  type="button"
                  role="tab"
                  aria-selected={signalTab === 'daily'}
                  className={`subtab-btn ${signalTab === 'daily' ? 'active' : ''}`}
                  onClick={() => setSignalTab('daily')}
                >
                  <CalendarClock size={14} />
                  <span>Signal Harian</span>
                </button>
                <button
                  id="subtab-history"
                  type="button"
                  role="tab"
                  aria-selected={signalTab === 'history'}
                  className={`subtab-btn ${signalTab === 'history' ? 'active' : ''}`}
                  onClick={() => setSignalTab('history')}
                >
                  <History size={14} />
                  <span>Riwayat</span>
                </button>
                <button
                  id="subtab-backtest"
                  type="button"
                  role="tab"
                  aria-selected={signalTab === 'backtest'}
                  className={`subtab-btn ${signalTab === 'backtest' ? 'active' : ''}`}
                  onClick={() => setSignalTab('backtest')}
                >
                  <FlaskConical size={14} />
                  <span>Uji Coba (Backtest)</span>
                </button>
              </div>

              {signalTab === 'analyze' && (
                <SignalAnalyzer
                  instruments={instruments}
                  activeSignal={activeSignal}
                  onSignalLoaded={setActiveSignal}
                  onSendToCalculator={handleSendToCalculator}
                />
              )}

              {signalTab === 'daily' && (
                <DailySignals
                  onOpenDetail={handleOpenSignalDetail}
                  onSendToCalculator={handleSendToCalculator}
                />
              )}

              {signalTab === 'history' && (
                <SignalHistory
                  instruments={instruments}
                  onOpenDetail={handleOpenSignalDetail}
                />
              )}

              {signalTab === 'backtest' && <SignalBacktest instruments={instruments} />}
            </>
          ) : (
            <TradingCalculator
              instruments={instruments}
              prefill={calcPrefill}
              onClearPrefill={() => setCalcPrefill(null)}
            />
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-disclaimer">
            <strong>Peringatan Risiko:</strong> Trading forex, emas, dan kripto berleverage berisiko tinggi dan dapat menyebabkan kerugian melebihi modal. Seluruh sinyal, indikator, dan kalkulator di aplikasi ini adalah alat bantu analisa & edukasi manual (tanpa eksekusi bot/EA otomatis), bukan nasihat keuangan dan bukan jaminan profit.
          </div>
          <div>
            SignalCerdas · Mesin Analisa Teknikal Deterministik · Data pasar publik via Yahoo Finance & Kraken OHLC · Riwayat tersimpan lokal (retensi otomatis 30 hari).
          </div>
        </div>
      </footer>
    </div>
  );
}
