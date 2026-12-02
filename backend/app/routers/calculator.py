from __future__ import annotations

from typing import List

from fastapi import APIRouter, HTTPException, Query

from app.config import CANONICAL_STYLE_IDS, INSTRUMENTS, TRADING_STYLES
from app.engine.calculator import calculate_position_size
from app.models import CalculatorRequest, CalculatorResult, InstrumentResponse
from app.services.market_data import MarketDataError, fetch_latest_price

router = APIRouter(prefix="/api", tags=["calculator"])


@router.get("/instruments", response_model=List[InstrumentResponse])
async def list_instruments() -> List[InstrumentResponse]:
    return [
        InstrumentResponse(
            id=spec.id,
            display_name=spec.display_name,
            category=spec.category,
            pip_size=spec.pip_size,
            decimals=spec.decimals,
            contract_size=spec.contract_size,
            description=spec.description,
            data_note=spec.data_note,
        )
        for spec in INSTRUMENTS.values()
    ]


@router.get("/styles")
async def list_trading_styles() -> list[dict]:
    return [
        {
            "id": TRADING_STYLES[sid].id,
            "label": TRADING_STYLES[sid].label,
            "timeframe": TRADING_STYLES[sid].timeframe_label,
            "htf": TRADING_STYLES[sid].htf_label,
            "description": TRADING_STYLES[sid].description,
        }
        for sid in CANONICAL_STYLE_IDS
    ]


@router.get("/price")
async def get_live_price(instrument: str = Query(..., examples=["XAU/USD"])) -> dict:
    spec = INSTRUMENTS.get(instrument)
    if not spec:
        raise HTTPException(status_code=400, detail=f"Instrumen tidak didukung: {instrument}")
    try:
        price, source = await fetch_latest_price(instrument)
    except MarketDataError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "instrument": spec.id,
        "price": round(price, spec.decimals),
        "decimals": spec.decimals,
        "source": source,
    }


@router.post("/calculator/lot", response_model=CalculatorResult)
async def calculate_lot(req: CalculatorRequest) -> CalculatorResult:
    spec = INSTRUMENTS.get(req.instrument)
    if not spec:
        raise HTTPException(status_code=400, detail=f"Instrumen tidak didukung: {req.instrument}")

    if req.current_price is not None:
        price = req.current_price
        source = "Input Manual / Dari Sinyal"
    else:
        try:
            price, source = await fetch_latest_price(req.instrument)
        except MarketDataError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    return calculate_position_size(req=req, current_price=price, price_source=source)
