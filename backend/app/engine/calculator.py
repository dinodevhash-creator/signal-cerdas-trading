from __future__ import annotations

import math
from typing import Literal, Optional

from app.config import INSTRUMENTS, InstrumentSpec
from app.models import CalculatorRequest, CalculatorResult


def compute_pip_value_per_standard_lot(spec: InstrumentSpec, current_price: float) -> float:
    """Compute value of 1 pip per 1.00 lot in account currency (USD for standard, USC for cent)."""
    if spec.quote_type == "USD_QUOTE":
        return spec.contract_size * spec.pip_size
    if spec.quote_type == "USD_BASE":
        return (spec.contract_size * spec.pip_size) / max(current_price, 1e-6)
    if spec.quote_type == "GOLD":
        # Standard: 100 oz * $0.10 = $10.00/pip | Cent: 1 oz * $0.10 = $0.10 = 10.00 USC/pip
        return spec.contract_size * spec.pip_size
    if spec.quote_type == "CRYPTO":
        # Standard: 1 BTC * $1.00 = $1.00/pip | Cent: 0.01 BTC * $1.00 = $0.01 = 1.00 USC/pip
        return spec.contract_size * spec.pip_size
    return spec.contract_size * spec.pip_size


def compute_margin_per_standard_lot(
    spec: InstrumentSpec,
    current_price: float,
    leverage: int,
) -> float:
    """Estimate required margin for 1.00 lot in account currency (USD for standard, USC for cent)."""
    if spec.quote_type == "USD_BASE":
        notional_account = spec.contract_size
    else:
        notional_account = spec.contract_size * current_price
    return notional_account / max(leverage, 1)


def calculate_position_size(
    req: CalculatorRequest,
    current_price: float,
    price_source: str,
) -> CalculatorResult:
    spec = INSTRUMENTS.get(req.instrument)
    if not spec:
        raise ValueError(f"Instrumen tidak didukung: {req.instrument}")

    is_cent = req.account_type == "USC"
    usd_divisor = 100.0 if is_cent else 1.0
    currency_unit = "USC" if is_cent else "USD"
    lot_unit_label = "lot cent" if is_cent else "lot"

    # Convert point to pip if needed (1 pip = 10 points)
    sl_pips = req.stop_loss_distance / 10.0 if req.distance_unit == "point" else req.stop_loss_distance
    tp_pips: Optional[float] = None
    if req.take_profit_distance is not None:
        tp_pips = (
            req.take_profit_distance / 10.0
            if req.distance_unit == "point"
            else req.take_profit_distance
        )

    balance_account = req.balance_usd  # input balance in selected account currency (USD or USC)
    balance_real_usd = balance_account / usd_divisor

    # Numerically identical in account currency (1 lot cent = 1/100 std lot, 1 USD = 100 USC)
    pip_val_per_lot_account = compute_pip_value_per_standard_lot(spec, current_price)
    desired_risk_account = balance_account * (req.risk_percent / 100.0)

    raw_lot = desired_risk_account / max(sl_pips * pip_val_per_lot_account, 1e-9)
    # Round down to broker 0.01 lot step so actual risk never exceeds desired risk
    recommended_lot = math.floor(raw_lot * 100.0) / 100.0
    standard_lot_eq = recommended_lot / 100.0 if is_cent else recommended_lot

    pip_val_pos_account = recommended_lot * pip_val_per_lot_account
    actual_risk_account = recommended_lot * sl_pips * pip_val_per_lot_account
    actual_risk_pct = (actual_risk_account / balance_account) * 100.0 if balance_account > 0 else 0.0

    potential_profit_account: Optional[float] = None
    rr_ratio: Optional[float] = None
    if tp_pips is not None and sl_pips > 0:
        potential_profit_account = recommended_lot * tp_pips * pip_val_per_lot_account
        rr_ratio = round(tp_pips / sl_pips, 2)

    margin_per_lot_account = compute_margin_per_standard_lot(spec, current_price, req.leverage)
    required_margin_account = recommended_lot * margin_per_lot_account
    margin_pct = (required_margin_account / balance_account) * 100.0 if balance_account > 0 else 0.0

    # Real USD equivalents (divide by 100 for USC accounts)
    desired_risk_usd = desired_risk_account / usd_divisor
    actual_risk_usd = actual_risk_account / usd_divisor
    potential_profit_usd = (
        potential_profit_account / usd_divisor if potential_profit_account is not None else None
    )
    required_margin_usd = required_margin_account / usd_divisor
    pip_val_pos_usd = pip_val_pos_account / usd_divisor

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
            f"Ukuran lot terhitung di bawah 0,01 {lot_unit_label} (minimum broker). "
            "Pertimbangkan memperkecil jarak Stop Loss, menambah saldo, atau beralih ke akun USD Cent (USC)."
            if not is_cent
            else "Ukuran lot terhitung di bawah 0,01 lot cent (minimum broker). Pertimbangkan memperkecil jarak Stop Loss atau menambah saldo."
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

    if required_margin_account > balance_account * 0.5:
        risk_warning += " Perhatian: Margin yang dibutuhkan melebihi 50% saldo akun."

    effective_contract = spec.contract_size / 100.0 if is_cent else spec.contract_size
    contract_fmt = f"{effective_contract:,.2f}" if effective_contract < 1 else f"{effective_contract:,.0f}"
    if is_cent:
        contract_assumption = (
            f"Akun USD Cent (USC · $1 = 100 USC) · 1 lot cent = {contract_fmt} unit "
            f"(0,01 lot standar) · 1 pip = {spec.pip_size}. Cocokkan spesifikasi kontrak cent dengan broker Anda."
        )
    else:
        contract_assumption = (
            f"Akun USD Standar · 1 lot = {contract_fmt} unit · 1 pip = {spec.pip_size} "
            f"(1 pip = 10 point). Sesuaikan spesifikasi kontrak dengan broker Anda."
        )

    return CalculatorResult(
        instrument=spec.id,
        display_name=spec.display_name,
        account_type=req.account_type,
        currency_unit=currency_unit,
        lot_unit_label=lot_unit_label,
        current_price=round(current_price, spec.decimals),
        price_source=price_source,
        balance_account=round(balance_account, 2),
        balance_usd=round(balance_real_usd, 2),
        risk_percent=round(req.risk_percent, 2),
        stop_loss_pips=round(sl_pips, 2),
        take_profit_pips=round(tp_pips, 2) if tp_pips is not None else None,
        raw_lot_size=round(raw_lot, 4),
        recommended_lot_size=round(recommended_lot, 2),
        standard_lot_equivalent=round(standard_lot_eq, 4),
        pip_value_per_lot_account=round(pip_val_per_lot_account, 2),
        pip_value_for_position_account=round(pip_val_pos_account, 4),
        pip_value_per_standard_lot=round(pip_val_per_lot_account, 2),
        pip_value_for_position=round(pip_val_pos_usd, 4),
        desired_risk_account=round(desired_risk_account, 2),
        actual_risk_account=round(actual_risk_account, 2),
        potential_profit_account=round(potential_profit_account, 2) if potential_profit_account is not None else None,
        required_margin_account=round(required_margin_account, 2),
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
