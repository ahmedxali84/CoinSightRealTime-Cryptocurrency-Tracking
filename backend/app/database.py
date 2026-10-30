"""
Database layer - PostgreSQL (if configured) or local SQLite
All stores keep one row per coin (UPSERT on coin_id), same as the original schema.
"""

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from .config import Config, logger

TABLE_NAME = "crypto_market"

# column -> SQLite type (PostgreSQL types are in sql/schema.sql)
COLUMN_TYPES = {
    "coin_id": "TEXT UNIQUE NOT NULL",
    "symbol": "TEXT NOT NULL",
    "name": "TEXT NOT NULL",
    "image": "TEXT",
    "current_price": "REAL",
    "market_cap": "INTEGER",
    "total_volume": "INTEGER",
    "high_24h": "REAL",
    "low_24h": "REAL",
    "price_change_1h": "REAL",
    "price_change_24h": "REAL",
    "price_change_7d": "REAL",
    "price_change_30d": "REAL",
    "ath": "REAL",
    "ath_change_percentage": "REAL",
    "market_cap_rank": "INTEGER",
    "volatility_score": "REAL",
    "sparkline": "TEXT",  # JSON array of hourly prices (7 days)
    "extracted_at": "TEXT",
}
COLUMNS = list(COLUMN_TYPES)

SQLITE_SCHEMA = f"""
CREATE TABLE IF NOT EXISTS {TABLE_NAME} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    {", ".join(f"{c} {t}" for c, t in COLUMN_TYPES.items())}
);
CREATE INDEX IF NOT EXISTS idx_coin_id ON {TABLE_NAME}(coin_id);
CREATE INDEX IF NOT EXISTS idx_extracted_at ON {TABLE_NAME}(extracted_at);
"""

# PostgreSQL queries live in backend/sql/*.sql
SQL_DIR = Path(__file__).resolve().parent.parent / "sql"


def _load_sql(name):
    return (SQL_DIR / name).read_text(encoding="utf-8")


def _encode(coin):
    row = {c: coin.get(c) for c in COLUMNS}
    row["sparkline"] = json.dumps(coin.get("sparkline") or [])
    return row


def _decode(row):
    row = dict(row)
    try:
        row["sparkline"] = json.loads(row.get("sparkline") or "[]")
    except (TypeError, ValueError):
        row["sparkline"] = []
    return row


class SQLiteStore:
    """Local SQLite storage"""

    backend = "sqlite"

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        with self._connect() as conn:
            conn.executescript(SQLITE_SCHEMA)
            self._migrate(conn)
        logger.info(f"Database ready (SQLite: {path})")

    def _connect(self):
        conn = sqlite3.connect(self.path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _migrate(self, conn):
        """Add columns introduced after the table was first created"""
        existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({TABLE_NAME})")}
        for col, col_type in COLUMN_TYPES.items():
            if col not in existing:
                conn.execute(f"ALTER TABLE {TABLE_NAME} ADD COLUMN {col} {col_type.replace(' UNIQUE NOT NULL', '').replace(' NOT NULL', '')}")
                logger.info(f"Added column {col}")

    def save_coins(self, coins_data):
        placeholders = ", ".join("?" for _ in COLUMNS)
        updates = ", ".join(f"{c} = excluded.{c}" for c in COLUMNS if c != "coin_id")
        sql = (
            f"INSERT INTO {TABLE_NAME} ({', '.join(COLUMNS)}) VALUES ({placeholders}) "
            f"ON CONFLICT(coin_id) DO UPDATE SET {updates}"
        )
        rows = [tuple(_encode(coin)[c] for c in COLUMNS) for coin in coins_data]
        with self.lock, self._connect() as conn:
            conn.executemany(sql, rows)

    def get_coins(self):
        with self._connect() as conn:
            rows = conn.execute(
                f"SELECT {', '.join(COLUMNS)} FROM {TABLE_NAME} ORDER BY extracted_at DESC"
            ).fetchall()
        return [_decode(r) for r in rows]


class PostgresStore:
    """Local / self-hosted PostgreSQL storage"""

    backend = "postgres"

    def __init__(self, url):
        from psycopg2.pool import ThreadedConnectionPool

        # ETL thread, agent thread and API requests share a small pool
        self.pool = ThreadedConnectionPool(1, 5, dsn=url)
        self.upsert_sql = _load_sql("upsert_coins.sql")
        self.select_sql = _load_sql("get_coins.sql")
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(_load_sql("schema.sql"))
        logger.info("Database ready (PostgreSQL)")

    @contextmanager
    def _connect(self):
        """Pooled connection; commits on success, rolls back on error"""
        conn = self.pool.getconn()
        try:
            with conn:
                yield conn
        finally:
            self.pool.putconn(conn)

    def save_coins(self, coins_data):
        from psycopg2.extras import execute_values

        rows = [tuple(_encode(coin)[c] for c in COLUMNS) for coin in coins_data]
        # One statement, one transaction for all coins
        with self._connect() as conn:
            with conn.cursor() as cur:
                execute_values(cur, self.upsert_sql, rows, page_size=len(rows) or 1)

    def get_coins(self):
        from psycopg2.extras import RealDictCursor

        with self._connect() as conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(self.select_sql)
                rows = cur.fetchall()
        coins = []
        for row in rows:
            coin = _decode(row)
            if isinstance(coin["extracted_at"], datetime):
                coin["extracted_at"] = coin["extracted_at"].isoformat()
            coins.append(coin)
        return coins


class DatabaseManager:
    """Handles all database operations"""

    def __init__(self):
        if Config.DATABASE_URL:
            self.store = PostgresStore(Config.DATABASE_URL)
        else:
            self.store = SQLiteStore(Config.SQLITE_PATH)

    @property
    def backend(self):
        return self.store.backend

    def save_coins(self, coins_data):
        """Save coins with UPSERT"""
        try:
            if not coins_data:
                return False
            self.store.save_coins(coins_data)
            logger.info(f"Saved {len(coins_data)} coins")
            return True
        except Exception as e:
            logger.error(f"Save failed: {e}")
            return False

    def get_coins(self):
        """Get latest coins (unique by coin_id)"""
        try:
            seen = {}
            for coin in self.store.get_coins():
                if coin["coin_id"] not in seen:
                    seen[coin["coin_id"]] = coin
            return list(seen.values())
        except Exception as e:
            logger.error(f"Fetch failed: {e}")
            return []
