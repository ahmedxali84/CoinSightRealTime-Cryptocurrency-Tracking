-- =====================================================================
-- CoinSight: create all 10 tables in pgAdmin
-- =====================================================================
-- How to run:
--   pgAdmin -> right-click coinsight_db -> Query Tool -> open this file -> F5 (Execute)
--   Then: coinsight_db -> Schemas -> public -> Tables -> right-click -> Refresh
--
-- Safe to run again: every statement uses IF NOT EXISTS, nothing is dropped
-- and no data is changed. The backend runs the same SQL on startup.
--
-- This file is the four schema files below joined together, in the order the
-- tables depend on each other. If a schema file changes, rebuild this file.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Coins (crypto_market)   (from backend/sql/schema.sql)
-- ---------------------------------------------------------------------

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

-- ---------------------------------------------------------------------
-- 2-4, 9-10. Users, sessions, watchlist, portfolio, alerts   (from backend/sql/users/schema.sql)
-- ---------------------------------------------------------------------

-- CoinSight user accounts (PostgreSQL)
-- Run automatically by the backend on startup (safe to re-run: IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,          -- stored lowercase
    password_hash TEXT NOT NULL,         -- pbkdf2_sha256$iterations$salt$hash, never the password
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_login_at TIMESTAMPTZ
);

-- One row per logged-in browser. Only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at BIGINT NOT NULL           -- unix seconds
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

-- Links users to coins: each row is one coin a user starred.
-- users (1) -> (many) user_watchlist (many) <- (1) crypto_market
CREATE TABLE IF NOT EXISTS user_watchlist (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coin_id TEXT NOT NULL REFERENCES crypto_market(coin_id) ON DELETE CASCADE,
    added_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (user_id, coin_id)
);

CREATE INDEX IF NOT EXISTS idx_user_watchlist_coin ON user_watchlist(coin_id);

-- A user's coin purchases (one row per buy; several rows per coin allowed)
-- users (1) -> (many) portfolio_holdings (many) <- (1) crypto_market
CREATE TABLE IF NOT EXISTS portfolio_holdings (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coin_id TEXT NOT NULL REFERENCES crypto_market(coin_id) ON DELETE CASCADE,
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
    buy_price DOUBLE PRECISION NOT NULL CHECK (buy_price >= 0),   -- USD per coin
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_user ON portfolio_holdings(user_id);

-- "Tell me when BTC goes above $100k". Checked after every ETL run.
-- users (1) -> (many) price_alerts (many) <- (1) crypto_market
CREATE TABLE IF NOT EXISTS price_alerts (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coin_id TEXT NOT NULL REFERENCES crypto_market(coin_id) ON DELETE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('above', 'below')),
    target_price DOUBLE PRECISION NOT NULL CHECK (target_price > 0),
    created_at TIMESTAMPTZ NOT NULL,
    triggered_at TIMESTAMPTZ,            -- NULL while the alert is still waiting
    triggered_price DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS idx_price_alerts_user ON price_alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_price_alerts_waiting ON price_alerts(coin_id) WHERE triggered_at IS NULL;

-- ---------------------------------------------------------------------
-- 5-6. ETL runs + price history   (from backend/sql/market/schema.sql)
-- ---------------------------------------------------------------------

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

-- ---------------------------------------------------------------------
-- 7-8. AI agent news + analyses   (from backend/sql/agent/schema.sql)
-- ---------------------------------------------------------------------

-- AI news agent (PostgreSQL). Run automatically on startup (safe to re-run).

-- Every headline the agent has read (CoinDesk, Cointelegraph, Decrypt)
CREATE TABLE IF NOT EXISTS news_articles (
    id TEXT PRIMARY KEY,                 -- hash of the link (or title) from the feed
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT,
    link TEXT,
    published_at TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles(published_at);

-- Every LLM analysis and what the agent did with it
CREATE TABLE IF NOT EXISTS agent_analyses (
    id BIGSERIAL PRIMARY KEY,
    analyzed_at TIMESTAMPTZ NOT NULL,
    triggered_by TEXT,                   -- scheduled | manual | after_realized | after_expired
    model TEXT,
    sentiment TEXT,                      -- bearish | neutral | bullish
    crash_risk INTEGER,                  -- 0-100
    expected_market_move_pct DOUBLE PRECISION,
    horizon_hours INTEGER,
    confidence DOUBLE PRECISION,         -- 0-1
    action TEXT NOT NULL,                -- issued | withdrawn | no_action
    command_id TEXT,
    headlines_read INTEGER,
    new_headlines INTEGER,
    summary TEXT,
    affected_coins JSONB,
    key_events JSONB
);
CREATE INDEX IF NOT EXISTS idx_agent_analyses_time ON agent_analyses(analyzed_at);

COMMIT;

-- Check: should list 10 tables
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
