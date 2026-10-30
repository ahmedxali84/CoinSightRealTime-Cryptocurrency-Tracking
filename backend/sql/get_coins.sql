-- Latest data for all coins, newest first

SELECT
    coin_id, symbol, name, image, current_price, market_cap, total_volume,
    high_24h, low_24h, price_change_1h, price_change_24h, price_change_7d,
    price_change_30d, ath, ath_change_percentage, market_cap_rank,
    volatility_score, sparkline, extracted_at
FROM crypto_market
ORDER BY extracted_at DESC;
