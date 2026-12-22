-- A user's alerts with the latest price; waiting alerts first (price_alerts <-> crypto_market)
SELECT
    a.id, a.coin_id, m.symbol, m.name, m.image, a.direction, a.target_price,
    m.current_price, a.created_at, a.triggered_at, a.triggered_price
FROM price_alerts a
JOIN crypto_market m ON m.coin_id = a.coin_id
WHERE a.user_id = %s
ORDER BY (a.triggered_at IS NULL) DESC, COALESCE(a.triggered_at, a.created_at) DESC;
