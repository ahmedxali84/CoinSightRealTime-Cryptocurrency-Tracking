-- Stored price history of one coin since a time, oldest first
SELECT recorded_at, price, market_cap, total_volume, price_change_24h
FROM coin_price_history
WHERE coin_id = %s AND recorded_at >= %s
ORDER BY recorded_at;
