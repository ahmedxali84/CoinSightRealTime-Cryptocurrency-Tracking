-- A user's watchlist with live market data (users <-> user_watchlist <-> crypto_market)
SELECT
    m.coin_id, m.symbol, m.name, m.image, m.current_price,
    m.price_change_24h, m.market_cap, m.market_cap_rank, w.added_at
FROM user_watchlist w
JOIN crypto_market m ON m.coin_id = w.coin_id
WHERE w.user_id = %s
ORDER BY w.added_at DESC;
