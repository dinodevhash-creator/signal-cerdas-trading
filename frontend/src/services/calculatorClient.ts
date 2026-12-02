import type { CalculatorRequest, CalculatorResult } from '../types/trading';

interface ClientInstrumentSpec {
  id: string;
  display_name: string;
  pip_size: number;
  decimals: number;
  contract_size: number;
  quote_type: 'GOLD' | 'USD_QUOTE' | 'USD_BASE' | 'CRYPTO';
  fallback_price: number;
}

const SPECS: Record<string, ClientInstrumentSpec> = {
  'XAU/USD': { id: 'XAU/USD', display_name: 'XAU/USD (Emas)', pip_size: 0.1, decimals: 2, contract_size: 100, quote_type: 'GOLD', fallback_price: 2650 },
  'XAG/USD': { id: 'XAG/USD', display_name: 'XAG/USD (Perak)', pip_size: 0.01, decimals: 3, contract_size: 5000, quote_type: 'GOLD', fallback_price: 31 },
  'EUR/USD': { id: 'EUR/USD', display_name: 'EUR/USD', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_QUOTE', fallback_price: 1.08 },
  'GBP/USD': { id: 'GBP/USD', display_name: 'GBP/USD', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_QUOTE', fallback_price: 1.30 },
  'USD/JPY': { id: 'USD/JPY', display_name: 'USD/JPY', pip_size: 0.01, decimals: 3, contract_size: 100000, quote_type: 'USD_BASE', fallback_price: 155 },
  'AUD/USD': { id: 'AUD/USD', display_name: 'AUD/USD', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_QUOTE', fallback_price: 0.65 },
  'NZD/USD': { id: 'NZD/USD', display_name: 'NZD/USD', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_QUOTE', fallback_price: 0.59 },
  'USD/CHF': { id: 'USD/CHF', display_name: 'USD/CHF', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_BASE', fallback_price: 0.88 },
  'USD/CAD': { id: 'USD/CAD', display_name: 'USD/CAD', pip_size: 0.0001, decimals: 5, contract_size: 100000, quote_type: 'USD_BASE', fallback_price: 1.40 },
  'BTC/USD': { id: 'BTC/USD', display_name: 'BTC/USD (Bitcoin)', pip_size: 1.0, decimals: 2, contract_size: 1, quote_type: 'CRYPTO', fallback_price: 60000 },
  'ETH/USD': { id: 'ETH/USD', display_name: 'ETH/USD (Ethereum)', pip_size: 0.1, decimals: 2, contract_size: 1, quote_type: 'CRYPTO', fallback_price: 2500 },
};

export function calculateLotClient(
  req: CalculatorRequest,
  snapshotPrice?: number,
): CalculatorResult {
  const spec = SPECS[req.instrument] ?? SPECS['XAU/USD'];
  const currentPrice = req.current_price ?? snapshotPrice ?? spec.fallback_price;
  const priceSource = req.current_price
    ? 'Input Manual / Dari Sinyal'
    : snapshotPrice
      ? 'Snapshot Pasar Terakhir'
      : 'Harga Referensi Standar';

  const slPips =
    req.distance_unit === 'point' ? req.stop_loss_distance / 10 : req.stop_loss_distance;
  const tpPips =
    req.take_profit_distance !== null
      ? req.distance_unit === 'point'
        ? req.take_profit_distance / 10
        : req.take_profit_distance
      : null;

  const pipValStd =
    spec.quote_type === 'USD_BASE'
      ? (spec.contract_size * spec.pip_size) / Math.max(currentPrice, 1e-6)
      : spec.contract_size * spec.pip_size;

  const desiredRiskUsd = req.balance_usd * (req.risk_percent / 100);
  const rawLot = desiredRiskUsd / Math.max(slPips * pipValStd, 1e-9);
  const recommendedLot = Math.floor(rawLot * 100) / 100;

  const pipValPos = recommendedLot * pipValStd;
  const actualRiskUsd = recommendedLot * slPips * pipValStd;
  const actualRiskPct = req.balance_usd > 0 ? (actualRiskUsd / req.balance_usd) * 100 : 0;

  const potentialProfitUsd = tpPips !== null ? recommendedLot * tpPips * pipValStd : null;
  const rrRatio = tpPips !== null && slPips > 0 ? Number((tpPips / slPips).toFixed(2)) : null;

  const notionalUsd =
    spec.quote_type === 'USD_BASE' ? spec.contract_size : spec.contract_size * currentPrice;
  const requiredMarginUsd = recommendedLot * (notionalUsd / Math.max(req.leverage, 1));
  const marginPct = req.balance_usd > 0 ? (requiredMarginUsd / req.balance_usd) * 100 : 0;

  const actualRiskIdr = req.usd_to_idr ? Math.round(actualRiskUsd * req.usd_to_idr) : null;
  const potentialProfitIdr =
    req.usd_to_idr && potentialProfitUsd !== null
      ? Math.round(potentialProfitUsd * req.usd_to_idr)
      : null;

  let riskLevel: 'SAFE' | 'MODERATE' | 'HIGH' = 'SAFE';
  let riskWarning = 'Sesuai batas manajemen risiko sehat (1%–2% per posisi).';
  if (recommendedLot < 0.01) {
    riskLevel = 'HIGH';
    riskWarning =
      'Ukuran lot terhitung di bawah 0,01 lot (lot minimum broker). Pertimbangkan memperkecil jarak Stop Loss atau menambah saldo.';
  } else if (req.risk_percent > 2.5) {
    riskLevel = 'HIGH';
    riskWarning = `Risiko tinggi (${req.risk_percent.toFixed(1)}% per posisi). Batas disiplin umumnya 1%–2% per posisi.`;
  } else if (req.risk_percent > 1.5) {
    riskLevel = 'MODERATE';
    riskWarning = 'Risiko moderat (2%–2,5%). Pastikan hanya membuka maksimal 1–2 posisi bersamaan.';
  }

  if (requiredMarginUsd > req.balance_usd * 0.5) {
    riskWarning += ' Perhatian: Margin yang dibutuhkan melebihi 50% saldo akun.';
  }

  const round = (n: number, d = 2) => Number(n.toFixed(d));

  return {
    instrument: spec.id,
    display_name: spec.display_name,
    current_price: round(currentPrice, spec.decimals),
    price_source: priceSource,
    balance_usd: round(req.balance_usd, 2),
    risk_percent: round(req.risk_percent, 2),
    stop_loss_pips: round(slPips, 2),
    take_profit_pips: tpPips !== null ? round(tpPips, 2) : null,
    raw_lot_size: round(rawLot, 4),
    recommended_lot_size: round(recommendedLot, 2),
    pip_value_per_standard_lot: round(pipValStd, 2),
    pip_value_for_position: round(pipValPos, 4),
    desired_risk_usd: round(desiredRiskUsd, 2),
    actual_risk_usd: round(actualRiskUsd, 2),
    actual_risk_percent: round(actualRiskPct, 2),
    potential_profit_usd: potentialProfitUsd !== null ? round(potentialProfitUsd, 2) : null,
    risk_reward_ratio: rrRatio,
    required_margin_usd: round(requiredMarginUsd, 2),
    margin_percent_of_balance: round(marginPct, 2),
    actual_risk_idr: actualRiskIdr,
    potential_profit_idr: potentialProfitIdr,
    risk_level: riskLevel,
    risk_warning: riskWarning,
    contract_assumption: `Akun USD · 1 lot = ${spec.contract_size.toLocaleString('id-ID')} unit · 1 pip = ${spec.pip_size} (1 pip = 10 point). Sesuaikan spesifikasi kontrak dengan broker Anda.`,
  };
}
