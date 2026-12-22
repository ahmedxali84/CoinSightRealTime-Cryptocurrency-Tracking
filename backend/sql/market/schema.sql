-- Market history (PostgreSQL). Run automatically on startup (safe to re-run).

-- One row per ETL run (every minute + every "Sync now")
CREATE TABLE IF NOT EXISTS etl_runs (
    id BIGSERIAL PRIMARY KEY,
    triggered_by TEXT NOT NULL,          -- scheduled | manual
    status TEXT NOT NULL,                -- success | failed
    started_at TIMESTAMPTZ NOT NULL,
    finished_at TIMESTAMPTZ NOT NULL,
    duration_ms INTEGER,
    coins_saved INTEGER NOT NULL DEFAULT 0,
    error TEXT
);
CREATE INDEX IF NOT EXISTS idx_etl_runs_started ON etl_runs(started_at);

-- Price of every coin at every successful ETL run (crypto_market only keeps the latest)
-- crypto_market (1) -> (many) coin_price_history (many) <- (1) etl_runs
CREATE TABLE IF NOT EXISTS coin_price_history (
    id BIGSERIAL PRIMARY KEY,
    coin_id TEXT NOT NULL REFERENCES crypto_market(coin_id) ON DELETE CASCADE,
    etl_run_id BIGINT REFERENCES etl_runs(id) ON DELETE SET NULL,
    price DOUBLE PRECISION,
    market_cap BIGINT,
    total_volume BIGINT,
    price_change_24h DOUBLE PRECISION,
    recorded_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_price_history_coin_time ON coin_price_history(coin_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_price_history_time ON coin_price_history(recorded_at);
