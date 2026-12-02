from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional

from app.config import DEFAULT_DB_PATH, HISTORY_RETENTION_DAYS
from app.models import HistoryItem, SignalAnalysis
from app.services.market_data import WIB_TZ


class SignalStorage:
    def __init__(self, db_path: str = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS signal_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    instrument TEXT NOT NULL,
                    display_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    style TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    current_price REAL NOT NULL,
                    entry REAL,
                    stop_loss REAL,
                    take_profit_1 REAL,
                    take_profit_2 REAL,
                    sl_pips REAL,
                    risk_reward_2 REAL,
                    confidence INTEGER NOT NULL,
                    decimals INTEGER NOT NULL,
                    pip_size REAL NOT NULL,
                    headline TEXT NOT NULL,
                    fetched_at_wib TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    is_daily INTEGER NOT NULL DEFAULT 0,
                    daily_date_wib TEXT,
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_history_created ON signal_history(created_at_utc DESC)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_history_daily ON signal_history(is_daily, daily_date_wib)"
            )

    def prune_expired(self) -> int:
        cutoff = (
            datetime.now(timezone.utc) - timedelta(days=HISTORY_RETENTION_DAYS)
        ).strftime("%Y-%m-%dT%H:%M:%SZ")
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM signal_history WHERE created_at_utc < ?",
                (cutoff,),
            )
            return cur.rowcount

    def save_signal(self, signal: SignalAnalysis, daily_date_wib: Optional[str] = None) -> int:
        self.prune_expired()
        created_utc = signal.fetched_at_utc or datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        payload = signal.model_dump_json()

        with self._connect() as conn:
            if signal.is_daily and daily_date_wib:
                conn.execute(
                    "DELETE FROM signal_history WHERE is_daily = 1 AND daily_date_wib = ? AND instrument = ?",
                    (daily_date_wib, signal.instrument),
                )
            cur = conn.execute(
                """
                INSERT INTO signal_history (
                    instrument, display_name, category, style, timeframe,
                    direction, current_price, entry, stop_loss, take_profit_1,
                    take_profit_2, sl_pips, risk_reward_2, confidence, decimals,
                    pip_size, headline, fetched_at_wib, created_at_utc,
                    is_daily, daily_date_wib, payload_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    signal.instrument,
                    signal.display_name,
                    signal.category,
                    signal.style,
                    signal.timeframe,
                    signal.direction,
                    signal.current_price,
                    signal.entry,
                    signal.stop_loss,
                    signal.take_profit_1,
                    signal.take_profit_2,
                    signal.sl_pips,
                    signal.risk_reward_2,
                    signal.confidence,
                    signal.decimals,
                    signal.pip_size,
                    signal.explanation.headline,
                    signal.fetched_at_wib,
                    created_utc,
                    1 if signal.is_daily else 0,
                    daily_date_wib,
                    payload,
                ),
            )
            return int(cur.lastrowid)

    def list_history(
        self,
        instrument: Optional[str] = None,
        direction: Optional[str] = None,
        limit: int = 50,
    ) -> List[HistoryItem]:
        self.prune_expired()
        query = (
            "SELECT id, instrument, display_name, category, style, timeframe, direction, "
            "current_price, entry, stop_loss, take_profit_1, take_profit_2, sl_pips, "
            "risk_reward_2, confidence, decimals, pip_size, headline, fetched_at_wib, "
            "created_at_utc, is_daily FROM signal_history WHERE 1=1"
        )
        params: list = []
        if instrument:
            query += " AND instrument = ?"
            params.append(instrument)
        if direction:
            query += " AND direction = ?"
            params.append(direction)
        query += " ORDER BY id DESC LIMIT ?"
        params.append(limit)

        with self._connect() as conn:
            rows = conn.execute(query, params).fetchall()

        return [
            HistoryItem(
                id=row["id"],
                instrument=row["instrument"],
                display_name=row["display_name"],
                category=row["category"],
                style=row["style"],
                timeframe=row["timeframe"],
                direction=row["direction"],
                current_price=row["current_price"],
                entry=row["entry"],
                stop_loss=row["stop_loss"],
                take_profit_1=row["take_profit_1"],
                take_profit_2=row["take_profit_2"],
                sl_pips=row["sl_pips"],
                risk_reward_2=row["risk_reward_2"],
                confidence=row["confidence"],
                decimals=row["decimals"],
                pip_size=row["pip_size"],
                headline=row["headline"],
                fetched_at_wib=row["fetched_at_wib"],
                created_at_utc=row["created_at_utc"],
                is_daily=bool(row["is_daily"]),
            )
            for row in rows
        ]

    def get_signal_by_id(self, history_id: int) -> Optional[SignalAnalysis]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, payload_json FROM signal_history WHERE id = ?",
                (history_id,),
            ).fetchone()
        if not row:
            return None
        data = json.loads(row["payload_json"])
        data["id"] = row["id"]
        return SignalAnalysis(**data)

    def delete_signal(self, history_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM signal_history WHERE id = ?", (history_id,))
            return cur.rowcount > 0

    def get_daily_signals(self, date_wib: Optional[str] = None) -> List[SignalAnalysis]:
        target_date = date_wib or datetime.now(WIB_TZ).strftime("%Y-%m-%d")
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, payload_json FROM signal_history "
                "WHERE is_daily = 1 AND daily_date_wib = ? ORDER BY id ASC",
                (target_date,),
            ).fetchall()

        results: List[SignalAnalysis] = []
        for row in rows:
            data = json.loads(row["payload_json"])
            data["id"] = row["id"]
            results.append(SignalAnalysis(**data))
        return results


storage = SignalStorage()
