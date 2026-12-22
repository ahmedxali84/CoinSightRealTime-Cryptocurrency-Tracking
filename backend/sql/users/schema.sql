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
