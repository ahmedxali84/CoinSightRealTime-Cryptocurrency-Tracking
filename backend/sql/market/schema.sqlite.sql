-- Market history (SQLite fallback) - same tables as schema.sql
CREATE TABLE IF NOT EXISTS etl_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    triggered_by TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    duration_ms INTEGER,
    coins_saved INTEGER NOT NULL DEFAULT 0,
    error TEXT
);
CREATE INDEX IF NOT EXISTS idx_etl_runs_started ON etl_runs(started_at);
CREATE TABLE IF NOT EXISTS coin_price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coin_id TEXT NOT NULL REFERENCES crypto_market(coin_id) ON DELETE CASCADE,
    etl_run_id INTEGER REFERENCES etl_runs(id) ON DELETE SET NULL,
    price REAL,
    market_cap INTEGER,
    total_volume INTEGER,
    price_change_24h REAL,
    recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_price_history_coin_time ON coin_price_history(coin_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_price_history_time ON coin_price_history(recorded_at);
