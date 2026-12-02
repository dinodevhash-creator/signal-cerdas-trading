from __future__ import annotations

from app.engine.calculator import calculate_position_size
from app.models import CalculatorRequest


def test_eurusd_lot_calculation():
    req = CalculatorRequest(
        instrument="EUR/USD",
        balance_usd=1000.0,
        risk_percent=1.0,
        stop_loss_distance=20.0,
        distance_unit="pip",
        take_profit_distance=40.0,
        leverage=100,
    )
    res = calculate_position_size(req, current_price=1.0800, price_source="Test")
    # $10 risk / (20 pips * $10/pip) = 0.05 lot
    assert res.recommended_lot_size == 0.05
    assert res.desired_risk_usd == 10.0
    assert res.actual_risk_usd == 10.0
    assert res.potential_profit_usd == 20.0
    assert res.risk_reward_ratio == 2.0
    assert res.risk_level == "SAFE"


def test_xauusd_point_to_pip_conversion():
    req = CalculatorRequest(
        instrument="XAU/USD",
        balance_usd=1000.0,
        risk_percent=1.0,
        stop_loss_distance=500.0,  # 500 points = 50 pips = $5.00 move
        distance_unit="point",
        take_profit_distance=1000.0,
        leverage=100,
    )
    res = calculate_position_size(req, current_price=2650.0, price_source="Test")
    assert res.stop_loss_pips == 50.0
    # $10 / (50 * $10) = 0.02 lot
    assert res.recommended_lot_size == 0.02
    assert res.actual_risk_usd == 10.0


def test_usdjpy_pip_value_and_high_risk_warning():
    req = CalculatorRequest(
        instrument="USD/JPY",
        balance_usd=2000.0,
        risk_percent=4.0,
        stop_loss_distance=40.0,
        distance_unit="pip",
        leverage=100,
    )
    res = calculate_position_size(req, current_price=150.0, price_source="Test")
    # 1 pip per std lot = 1000 / 150 = $6.67
    assert 6.6 <= res.pip_value_per_standard_lot <= 6.75
    assert res.risk_level == "HIGH"
    assert res.recommended_lot_size > 0


def test_xauusd_usd_cent_account_math():
    # Deposit $50 = 5,000 USC, 1% risk = 50 USC ($0.50), SL = 50 pip, leverage 1:500 @ $3,650
    req = CalculatorRequest(
        instrument="XAU/USD",
        account_type="USC",
        balance_usd=5000.0,
        risk_percent=1.0,
        stop_loss_distance=50.0,
        distance_unit="pip",
        take_profit_distance=100.0,
        leverage=500,
        usd_to_idr=16000.0,
    )
    res = calculate_position_size(req, current_price=3650.0, price_source="Test")
    assert res.account_type == "USC"
    assert res.currency_unit == "USC"
    assert res.lot_unit_label == "lot cent"
    assert res.balance_account == 5000.0
    assert res.balance_usd == 50.0
    assert res.recommended_lot_size == 0.10
    assert res.standard_lot_equivalent == 0.001
    assert res.actual_risk_account == 50.0
    assert res.actual_risk_usd == 0.50
    assert res.potential_profit_account == 100.0
    assert res.potential_profit_usd == 1.00
    assert res.required_margin_account == 73.0
    assert res.required_margin_usd == 0.73
    assert res.actual_risk_idr == 8000.0
    assert res.risk_level == "SAFE"


def test_eurusd_usd_cent_account_small_deposit():
    # Deposit $10 = 1,000 USC, 1% risk = 10 USC ($0.10), SL = 20 pip => 0.05 lot cent
    req = CalculatorRequest(
        instrument="EUR/USD",
        account_type="USC",
        balance_usd=1000.0,
        risk_percent=1.0,
        stop_loss_distance=20.0,
        distance_unit="pip",
        take_profit_distance=40.0,
        leverage=500,
    )
    res = calculate_position_size(req, current_price=1.0800, price_source="Test")
    assert res.recommended_lot_size == 0.05
    assert res.standard_lot_equivalent == 0.0005
    assert res.actual_risk_account == 10.0
    assert res.actual_risk_usd == 0.10
    assert res.potential_profit_account == 20.0
    assert res.potential_profit_usd == 0.20

