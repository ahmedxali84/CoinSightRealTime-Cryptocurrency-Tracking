-- =====================================================================
-- CoinSight: look at the data in all 10 tables (pgAdmin Query Tool)
-- =====================================================================
-- Select one query and press F5 to run only that one.
-- Read-only: nothing here changes data.
-- =====================================================================

-- Row count of every table
SELECT 'crypto_market' AS table_name, COUNT(*) AS rows FROM crypto_market
UNION ALL SELECT 'users', COUNT(*) FROM users
UNION ALL SELECT 'user_sessions', COUNT(*) FROM user_sessions
UNION ALL SELECT 'user_watchlist', COUNT(*) FROM user_watchlist
UNION ALL SELECT 'portfolio_holdings', COUNT(*) FROM portfolio_holdings
UNION ALL SELECT 'price_alerts', COUNT(*) FROM price_alerts
UNION ALL SELECT 'coin_price_history', COUNT(*) FROM coin_price_history
UNION ALL SELECT 'etl_runs', COUNT(*) FROM etl_runs
UNION ALL SELECT 'news_articles', COUNT(*) FROM news_articles
UNION ALL SELECT 'agent_analyses', COUNT(*) FROM agent_analyses;

-- How the tables are connected (foreign keys)
SELECT conrelid::regclass AS from_table, a.attname AS column_name, confrelid::regclass AS to_table
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
WHERE c.contype = 'f'
ORDER BY 1, 2;

-- 1. Coins
SELECT market_cap_rank, coin_id, symbol, name, current_price, price_change_24h, market_cap, extracted_at
FROM crypto_market ORDER BY market_cap_rank;

-- 2. Users (password_hash left out on purpose)
SELECT id, name, email, created_at, last_login_at FROM users ORDER BY id;

-- 3. Sessions (who is logged in)
SELECT u.name, u.email, s.created_at, to_timestamp(s.expires_at) AS expires_at
FROM user_sessions s JOIN users u ON u.id = s.user_id
ORDER BY s.created_at DESC;

-- 4. Watchlists
SELECT u.name AS user_name, m.symbol, m.name AS coin, m.current_price, w.added_at
FROM user_watchlist w
JOIN users u ON u.id = w.user_id
JOIN crypto_market m ON m.coin_id = w.coin_id
ORDER BY u.name, w.added_at DESC;

-- 9. Portfolios with profit / loss
SELECT u.name AS user_name, m.symbol, h.quantity, h.buy_price, m.current_price,
       ROUND((h.quantity * m.current_price)::numeric, 2) AS value_usd,
       ROUND((h.quantity * (m.current_price - h.buy_price))::numeric, 2) AS profit_usd,
       h.note, h.created_at
FROM portfolio_holdings h
JOIN users u ON u.id = h.user_id
JOIN crypto_market m ON m.coin_id = h.coin_id
ORDER BY u.name, h.created_at DESC;

-- 10. Price alerts (waiting first)
SELECT u.name AS user_name, m.symbol, a.direction, a.target_price, m.current_price,
       a.created_at, a.triggered_at, a.triggered_price
FROM price_alerts a
JOIN users u ON u.id = a.user_id
JOIN crypto_market m ON m.coin_id = a.coin_id
ORDER BY (a.triggered_at IS NULL) DESC, a.created_at DESC;

-- 5. Bitcoin price history, last 24 hours (change 'bitcoin' for another coin)
SELECT recorded_at, price, price_change_24h, market_cap
FROM coin_price_history
WHERE coin_id = 'bitcoin' AND recorded_at >= NOW() - INTERVAL '24 hours'
ORDER BY recorded_at DESC;

-- 6. Latest ETL runs
SELECT id, triggered_by, status, started_at, duration_ms, coins_saved, error
FROM etl_runs ORDER BY started_at DESC LIMIT 50;

-- 7. News the AI agent read
SELECT source, title, published_at, link
FROM news_articles ORDER BY COALESCE(published_at, first_seen_at) DESC LIMIT 50;

-- 8. AI agent analyses
SELECT analyzed_at, sentiment, crash_risk, expected_market_move_pct, horizon_hours, confidence, action, summary
FROM agent_analyses ORDER BY analyzed_at DESC LIMIT 50;
