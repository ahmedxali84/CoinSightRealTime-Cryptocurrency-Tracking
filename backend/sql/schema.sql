-- CoinSight PostgreSQL schema
-- Run automatically by the backend on startup (safe to re-run: IF NOT EXISTS).
-- Can also be run by hand in the pgAdmin Query Tool on coinsight_db.

CREATE TABLE IF NOT EXISTS crypto_market (
    id BIGSERIAL PRIMARY KEY,
    coin_id TEXT UNIQUE NOT NULL,
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    image TEXT,
    current_price FLOAT,
    market_cap BIGINT,
    total_volume BIGINT,
    high_24h FLOAT,
    low_24h FLOAT,
    price_change_1h FLOAT,
    price_change_24h FLOAT,
    price_change_7d FLOAT,
    price_change_30d FLOAT,
    ath FLOAT,
    ath_change_percentage FLOAT,
    market_cap_rank INTEGER,
    volatility_score FLOAT,
    sparkline TEXT,                      -- JSON array of hourly prices (7 days)
    extracted_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coin_id ON crypto_market(coin_id);
CREATE INDEX IF NOT EXISTS idx_extracted_at ON crypto_market(extracted_at);
