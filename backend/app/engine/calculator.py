from __future__ import annotations

import math
from typing import Literal, Optional

from app.config import INSTRUMENTS, InstrumentSpec
from app.models import CalculatorRequest, CalculatorResult


def compute_pip_value_per_standard_lot(spec: InstrumentSpec, current_price: float) -> float:
    """Compute value of 1 pip per 1.00 standard lot in USD account currency."""
    if spec.quote_type == "USD_QUOTE":
        return spec.contract_size * spec.pip_size
    if spec.quote_type == "USD_BASE":
        return (spec.contract_size * spec.pip_size) / max(current_price, 1e-6)
    if spec.quote_type == "GOLD":
        # 1 standard lot = 100 oz, 1 pip = $0.10 => $10.00/pip
        return spec.contract_size * spec.pip_size
    if spec.quote_type == "CRYPTO":
        # 1 standard lot = 1 BTC, 1 pip = $1.00 => $1.00/pip
        return spec.contract_size * spec.pip_size
    return spec.contract_size * spec.pip_size


def compute_margin_per_standard_lot(
    spec: InstrumentSpec,
    current_price: float,
    leverage: int,
) -> float:
    """Estimate required USD margin for 1.00 standard lot."""
    if spec.quote_type == "USD_BASE":
        notional_usd = spec.contract_size
    else:
        notional_usd = spec.contract_size * current_price
    return notional_usd / max(leverage, 1)


def calculate_position_size(
    req: CalculatorRequest,
    current_price: float,
    price_source: str,
) -> CalculatorResult:
    spec = INSTRUMENTS.get(req.instrument)
    if not spec:
        raise ValueError(f"Instrumen tidak didukung: {req.instrument}")

    # Convert point to pip if needed (1 pip = 10 points)
    sl_pips = req.stop_loss_distance / 10.0 if req.distance_unit == "point" else req.stop_loss_distance
    tp_pips: Optional[float] = None
    if req.take_profit_distance is not None:
        tp_pips = (
            req.take_profit_distance / 10.0
            if req.distance_unit == "point"
            else req.take_profit_distance
        )

    pip_val_std = compute_pip_value_per_standard_lot(spec, current_price)
    desired_risk_usd = req.balance_usd * (req.risk_percent / 100.0)

    raw_lot = desired_risk_usd / max(sl_pips * pip_val_std, 1e-9)
    # Round down to broker 0.01 micro-lot step to avoid exceeding desired risk
    recommended_lot = math.floor(raw_lot * 100.0) / 100.0

    pip_val_pos = recommended_lot * pip_val_std
    actual_risk_usd = recommended_lot * sl_pips * pip_val_std
    actual_risk_pct = (actual_risk_usd / req.balance_usd) * 100.0 if req.balance_usd > 0 else 0.0

    potential_profit_usd: Optional[float] = None
    rr_ratio: Optional[float] = None
    if tp_pips is not None and sl_pips > 0:
        potential_profit_usd = recommended_lot * tp_pips * pip_val_std
        rr_ratio = round(tp_pips / sl_pips, 2)

    margin_per_lot = compute_margin_per_standard_lot(spec, current_price, req.leverage)
    required_margin_usd = recommended_lot * margin_per_lot
    margin_pct = (required_margin_usd / req.balance_usd) * 100.0 if req.balance_usd > 0 else 0.0

    actual_risk_idr: Optional[float] = None
    potential_profit_idr: Optional[float] = None
    if req.usd_to_idr:
        actual_risk_idr = round(actual_risk_usd * req.usd_to_idr, 0)
        if potential_profit_usd is not None:
            potential_profit_idr = round(potential_profit_usd * req.usd_to_idr, 0)

    risk_level: Literal["SAFE", "MODERATE", "HIGH"] = "SAFE"
    if recommended_lot < 0.01:
        risk_level = "HIGH"
        risk_warning = (
            "Ukuran lot terhitung di bawah 0,01 lot (lot minimum broker). "
            "Pertimbangkan memperkecil jarak Stop Loss atau menambah saldo agar risiko tetap terkendali."
        )
    elif req.risk_percent <= 1.5:
        risk_level = "SAFE"
        risk_warning = "Sesuai batas manajemen risiko sehat (1%–2% per posisi)."
    elif req.risk_percent <= 2.5:
        risk_level = "MODERATE"
        risk_warning = "Risiko moderat (2%–2,5%). Pastikan hanya membuka maksimal 1–2 posisi bersamaan."
    else:
        risk_level = "HIGH"
        risk_warning = (
            f"Risiko tinggi ({req.risk_percent:.1f}% per posisi). "
            "Batas disiplin umumnya 1%–2% per posisi untuk menjaga ketahanan akun."
        )

    if required_margin_usd > req.balance_usd * 0.5:
        risk_warning += " Perhatian: Margin yang dibutuhkan melebihi 50% saldo akun."

    contract_assumption = (
        f"Akun USD · 1 lot = {spec.contract_size:,.0f} unit · 1 pip = {spec.pip_size} "
        f"(1 pip = 10 point). Sesuaikan spesifikasi kontrak dengan broker Anda."
    )

    return CalculatorResult(
        instrument=spec.id,
        display_name=spec.display_name,
        current_price=round(current_price, spec.decimals),
        price_source=price_source,
        balance_usd=round(req.balance_usd, 2),
        risk_percent=round(req.risk_percent, 2),
        stop_loss_pips=round(sl_pips, 2),
        take_profit_pips=round(tp_pips, 2) if tp_pips is not None else None,
        raw_lot_size=round(raw_lot, 4),
        recommended_lot_size=round(recommended_lot, 2),
        pip_value_per_standard_lot=round(pip_val_std, 2),
        pip_value_for_position=round(pip_val_pos, 4),
        desired_risk_usd=round(desired_risk_usd, 2),
        actual_risk_usd=round(actual_risk_usd, 2),
        actual_risk_percent=round(actual_risk_pct, 2),
        potential_profit_usd=round(potential_profit_usd, 2) if potential_profit_usd is not None else None,
        risk_reward_ratio=rr_ratio,
        required_margin_usd=round(required_margin_usd, 2),
        margin_percent_of_balance=round(margin_pct, 2),
        actual_risk_idr=actual_risk_idr,
        potential_profit_idr=potential_profit_idr,
        risk_level=risk_level,
        risk_warning=risk_warning,
        contract_assumption=contract_assumption,
    )
