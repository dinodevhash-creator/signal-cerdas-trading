import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, formatIdr, formatMoney, formatPrice, formatUsd } from '../services/api';
import type {
  AccountType,
  CalculatorPrefill,
  CalculatorResult,
  InstrumentInfo,
} from '../types/trading';

interface TradingCalculatorProps {
  instruments: InstrumentInfo[];
  prefill: CalculatorPrefill | null;
  onClearPrefill: () => void;
}

const LEVERAGE_OPTIONS = [30, 50, 100, 200, 300, 500, 1000, 2000];
const RISK_PRESETS = [0.5, 1, 1.5, 2];
const CENT_BALANCE_PRESETS = [
  { usc: 1000, label: '1.000 USC ($10)' },
  { usc: 5000, label: '5.000 USC ($50)' },
  { usc: 10000, label: '10.000 USC ($100)' },
  { usc: 25000, label: '25.000 USC ($250)' },
];

export function TradingCalculator({
  instruments,
  prefill,
  onClearPrefill,
}: TradingCalculatorProps) {
  const [accountType, setAccountType] = useState<AccountType>('USD');
  const [instrument, setInstrument] = useState<string>(prefill?.instrument ?? 'XAU/USD');
  const [balanceInput, setBalanceInput] = useState<string>('1000');
  const [riskPercent, setRiskPercent] = useState<string>('1');
  const [distanceUnit, setDistanceUnit] = useState<'pip' | 'point'>('pip');
  const [slDistance, setSlDistance] = useState<string>(
    prefill ? String(prefill.slPips) : '50',
  );
  const [tpDistance, setTpDistance] = useState<string>(
    prefill?.tpPips ? String(prefill.tpPips) : '100',
  );
  const [leverage, setLeverage] = useState<number>(500);
  const [manualPrice, setManualPrice] = useState<string>(
    prefill ? String(prefill.entryPrice) : '',
  );
  const [usdToIdr, setUsdToIdr] = useState<string>('16000');

  const [result, setResult] = useState<CalculatorResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefill) {
      setInstrument(prefill.instrument);
      setDistanceUnit('pip');
      setSlDistance(String(prefill.slPips));
      setTpDistance(prefill.tpPips ? String(prefill.tpPips) : String(Math.round(prefill.slPips * 2)));
      setManualPrice(String(prefill.entryPrice));
    }
  }, [prefill]);

  const handleSwitchAccountType = (nextType: AccountType) => {
    if (nextType === accountType) return;
    setAccountType(nextType);
    const currVal = parseFloat(balanceInput);
    if (nextType === 'USC') {
      // If user had default $1000 USD, offer friendly 5000 USC ($50); otherwise convert USD -> USC
      if (!Number.isFinite(currVal) || currVal === 1000) {
        setBalanceInput('5000');
      } else {
        setBalanceInput(String(Math.round(currVal * 100)));
      }
    } else {
      if (!Number.isFinite(currVal) || currVal === 5000) {
        setBalanceInput('1000');
      } else {
        setBalanceInput(String(Math.max(10, Number((currVal / 100).toFixed(2)))));
      }
    }
  };

  const handleFetchPrice = async (targetInstrument = instrument) => {
    setFetchingPrice(true);
    setError(null);
    try {
      const live = await api.getLivePrice(targetInstrument);
      setManualPrice(String(live.price));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengambil harga live.');
    } finally {
      setFetchingPrice(false);
    }
  };

  useEffect(() => {
    const bal = parseFloat(balanceInput);
    const risk = parseFloat(riskPercent);
    const sl = parseFloat(slDistance);
    const tp = parseFloat(tpDistance);
    const priceNum = parseFloat(manualPrice);
    const idrRate = parseFloat(usdToIdr);

    if (!Number.isFinite(bal) || bal <= 0 || !Number.isFinite(risk) || risk <= 0 || !Number.isFinite(sl) || sl <= 0) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.calculateLot({
          instrument,
          account_type: accountType,
          balance_usd: bal,
          risk_percent: risk,
          stop_loss_distance: sl,
          distance_unit: distanceUnit,
          take_profit_distance: Number.isFinite(tp) && tp > 0 ? tp : null,
          leverage,
          current_price: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null,
          usd_to_idr: Number.isFinite(idrRate) && idrRate > 0 ? idrRate : null,
        });
        setResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menghitung ukuran lot.');
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [accountType, instrument, balanceInput, riskPercent, slDistance, tpDistance, distanceUnit, leverage, manualPrice, usdToIdr]);

  const activeSpec = instruments.find((i) => i.id === instrument);
  const isCent = accountType === 'USC';
  const parsedBal = parseFloat(balanceInput);
  const centUsdEquiv = isCent && Number.isFinite(parsedBal) ? parsedBal / 100 : null;

  return (
    <div>
      {prefill && (
        <div className="prefill-banner">
          <span>
            Terisi otomatis dari sinyal <strong>{prefill.instrument}</strong> ({prefill.direction}{' '}
            · {prefill.timeframe}) — Entry{' '}
            <span className="mono">{prefill.entryPrice}</span>, SL{' '}
            <span className="mono">{prefill.slPips} pip</span>.
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 28, padding: '0 8px' }}
            onClick={onClearPrefill}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className="alert-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="calc-layout">
        {/* Left: Input Form */}
        <div className="panel panel-pad">
          <h2 className="panel-title" style={{ marginBottom: 16 }}>
            Parameter Manajemen Risiko
          </h2>

          <div className="calc-form-grid">
            {/* Account Type Toggle: USD Standard vs USD Cent (USC) */}
            <div className="field-group full">
              <span className="field-label">
                <span>Tipe Akun Broker</span>
                <span style={{ color: 'var(--gold-primary)', fontWeight: 500 }}>
                  {isCent ? '$1 USD = 100 USC · 1 lot cent = 0,01 lot standar' : 'Akun Standar USD'}
                </span>
              </span>
              <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <button
                  id="btn-acct-usd"
                  type="button"
                  className={`seg-btn ${!isCent ? 'active' : ''}`}
                  onClick={() => handleSwitchAccountType('USD')}
                >
                  USD Standar (USD)
                </button>
                <button
                  id="btn-acct-usc"
                  type="button"
                  className={`seg-btn ${isCent ? 'active' : ''}`}
                  onClick={() => handleSwitchAccountType('USC')}
                >
                  USD Cent (USC)
                </button>
              </div>
            </div>

            <div className="field-group full">
              <label htmlFor="calc-instrument" className="field-label">
                <span>Instrumen</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                  {activeSpec ? `1 pip = ${activeSpec.pip_size}` : ''}
                </span>
              </label>
              <select
                id="calc-instrument"
                className="select-control"
                value={instrument}
                onChange={(e) => {
                  const next = e.target.value;
                  setInstrument(next);
                  setManualPrice('');
                }}
              >
                {instruments.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.display_name} — {inst.category}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="calc-balance" className="field-label">
                <span>Saldo Akun ({isCent ? 'USC' : 'USD'})</span>
                {centUsdEquiv !== null && (
                  <span className="mono" style={{ color: 'var(--gold-primary)', fontWeight: 500 }}>
                    = {formatUsd(centUsdEquiv)}
                  </span>
                )}
              </label>
              <input
                id="calc-balance"
                type="number"
                min="10"
                step={isCent ? '500' : '50'}
                className="input-control mono"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
              />
              {isCent && (
                <div style={{ display: 'flex', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                  {CENT_BALANCE_PRESETS.map((p) => (
                    <button
                      key={p.usc}
                      type="button"
                      className="btn btn-ghost"
                      style={{
                        height: 25,
                        padding: '0 7px',
                        fontSize: 10.5,
                        borderColor:
                          parsedBal === p.usc ? 'var(--gold-primary)' : 'var(--border-subtle)',
                        color: parsedBal === p.usc ? 'var(--gold-primary)' : 'var(--text-secondary)',
                      }}
                      onClick={() => setBalanceInput(String(p.usc))}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="field-group">
              <label htmlFor="calc-risk" className="field-label">
                <span>Risiko per Posisi (%)</span>
              </label>
              <input
                id="calc-risk"
                type="number"
                min="0.1"
                max="50"
                step="0.25"
                className="input-control mono"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
              />
              <div style={{ display: 'flex', gap: 6, marginTop: 5 }}>
                {RISK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-ghost"
                    style={{
                      height: 25,
                      padding: '0 8px',
                      fontSize: 11,
                      borderColor:
                        parseFloat(riskPercent) === preset
                          ? 'var(--gold-primary)'
                          : 'var(--border-subtle)',
                      color:
                        parseFloat(riskPercent) === preset
                          ? 'var(--gold-primary)'
                          : 'var(--text-secondary)',
                    }}
                    onClick={() => setRiskPercent(String(preset))}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="calc-sl" className="field-label">
                <span>Stop Loss ({distanceUnit})</span>
              </label>
              <input
                id="calc-sl"
                type="number"
                min="1"
                step="1"
                className="input-control mono"
                value={slDistance}
                onChange={(e) => setSlDistance(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="calc-tp" className="field-label">
                <span>Take Profit ({distanceUnit})</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>Opsional</span>
              </label>
              <input
                id="calc-tp"
                type="number"
                min="1"
                step="1"
                className="input-control mono"
                value={tpDistance}
                onChange={(e) => setTpDistance(e.target.value)}
              />
            </div>

            <div className="field-group">
              <span className="field-label">Satuan Jarak</span>
              <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <button
                  type="button"
                  className={`seg-btn ${distanceUnit === 'pip' ? 'active' : ''}`}
                  onClick={() => setDistanceUnit('pip')}
                >
                  Pip
                </button>
                <button
                  type="button"
                  className={`seg-btn ${distanceUnit === 'point' ? 'active' : ''}`}
                  onClick={() => setDistanceUnit('point')}
                >
                  Point (10pt)
                </button>
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="calc-leverage" className="field-label">
                <span>Leverage Akun</span>
              </label>
              <select
                id="calc-leverage"
                className="select-control mono"
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
              >
                {LEVERAGE_OPTIONS.map((lev) => (
                  <option key={lev} value={lev}>
                    1 : {lev}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="calc-price" className="field-label">
                <span>Harga Referensi</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>Otomatis / Manual</span>
              </label>
              <div className="input-with-addon">
                <input
                  id="calc-price"
                  type="number"
                  step="any"
                  placeholder="Otomatis live"
                  className="input-control mono"
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  title="Ambil harga pasar live"
                  disabled={fetchingPrice}
                  onClick={() => void handleFetchPrice(instrument)}
                >
                  <RefreshCw size={14} className={fetchingPrice ? 'spinner' : ''} />
                </button>
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="calc-idr" className="field-label">
                <span>Kurs USD ke IDR</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>Opsional</span>
              </label>
              <input
                id="calc-idr"
                type="number"
                step="100"
                className="input-control mono"
                value={usdToIdr}
                onChange={(e) => setUsdToIdr(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Right: Live Result Summary */}
        <div className="panel panel-pad">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 14,
            }}
          >
            <h2 className="panel-title">
              Hasil Perhitungan ({isCent ? 'Akun USD Cent / USC' : 'Akun USD Standar'})
            </h2>
            {loading && <Loader2 size={16} className="spinner" style={{ color: 'var(--gold-primary)' }} />}
          </div>

          {result ? (
            <>
              <div className="lot-hero">
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    Ukuran Lot Direkomendasikan
                  </div>
                  <div className="lot-number mono">
                    {result.recommended_lot_size.toFixed(2)}{' '}
                    <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {result.lot_unit_label}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                    Nilai mentah {result.raw_lot_size.toFixed(4)} {result.lot_unit_label} (dibulatkan ke bawah per 0,01)
                    {result.account_type === 'USC' && (
                      <> · Setara <strong className="mono">{result.standard_lot_equivalent.toFixed(4)}</strong> lot standar</>
                    )}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Harga Digunakan</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
                    {formatPrice(result.current_price, activeSpec?.decimals ?? 2)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {result.price_source}
                  </div>
                </div>
              </div>

              <div className="metric-grid">
                <div className="metric-box">
                  <div className="metric-label">Risiko Aktual (jika kena SL)</div>
                  <div className="metric-val" style={{ color: 'var(--bear-text)' }}>
                    {formatMoney(result.actual_risk_account, result.account_type)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {result.account_type === 'USC' ? `${formatUsd(result.actual_risk_usd)} · ` : ''}
                    {result.actual_risk_percent.toFixed(2)}% saldo
                    {result.actual_risk_idr ? ` · ${formatIdr(result.actual_risk_idr)}` : ''}
                  </div>
                </div>

                <div className="metric-box">
                  <div className="metric-label">Potensi Profit (jika kena TP)</div>
                  <div className="metric-val" style={{ color: 'var(--bull-text)' }}>
                    {formatMoney(result.potential_profit_account, result.account_type)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {result.account_type === 'USC' && result.potential_profit_usd !== null
                      ? `${formatUsd(result.potential_profit_usd)} · `
                      : ''}
                    {result.risk_reward_ratio ? `R:R 1 : ${result.risk_reward_ratio}` : 'Tanpa target TP'}
                    {result.potential_profit_idr ? ` · ${formatIdr(result.potential_profit_idr)}` : ''}
                  </div>
                </div>

                <div className="metric-box">
                  <div className="metric-label">Nilai per 1 Pip (Posisi Anda)</div>
                  <div className="metric-val">
                    {formatMoney(result.pip_value_for_position_account, result.account_type)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {result.account_type === 'USC'
                      ? `${formatUsd(result.pip_value_for_position)}/pip · Per 1 lot cent: ${formatMoney(result.pip_value_per_lot_account, 'USC')}`
                      : `Per 1,00 lot: ${formatUsd(result.pip_value_per_standard_lot)}/pip`}
                  </div>
                </div>

                <div className="metric-box">
                  <div className="metric-label">Estimasi Margin Dibutuhkan</div>
                  <div className="metric-val">
                    {formatMoney(result.required_margin_account, result.account_type)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {result.account_type === 'USC' ? `${formatUsd(result.required_margin_usd)} · ` : ''}
                    {result.margin_percent_of_balance.toFixed(1)}% dari saldo (1:{leverage})
                  </div>
                </div>
              </div>

              <div className={`risk-callout ${result.risk_level}`}>
                {result.risk_level === 'SAFE' ? (
                  <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                ) : result.risk_level === 'MODERATE' ? (
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                )}
                <div>{result.risk_warning}</div>
              </div>

              <div
                style={{
                  marginTop: 14,
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                }}
              >
                <CheckCircle2 size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{result.contract_assumption}</span>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <p>Masukkan saldo akun, risiko %, dan jarak Stop Loss untuk menghitung ukuran lot.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
