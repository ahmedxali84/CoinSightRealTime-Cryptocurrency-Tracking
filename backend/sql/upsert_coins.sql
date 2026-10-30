-- Insert or update every coin from one ETL run (one row per coin_id).
-- The VALUES placeholder is filled by psycopg2 execute_values with one tuple per coin;
-- the column order here must match COLUMNS in app/database.py.
-- (Don't write a percent sign in this file outside the placeholder.)

INSERT INTO crypto_market (
    coin_id, symbol, name, image, current_price, market_cap, total_volume,
    high_24h, low_24h, price_change_1h, price_change_24h, price_change_7d,
    price_change_30d, ath, ath_change_percentage, market_cap_rank,
    volatility_score, sparkline, extracted_at
)
VALUES %s
ON CONFLICT (coin_id) DO UPDATE SET
    symbol = EXCLUDED.symbol,
    name = EXCLUDED.name,
    image = EXCLUDED.image,
    current_price = EXCLUDED.current_price,
    market_cap = EXCLUDED.market_cap,
    total_volume = EXCLUDED.total_volume,
    high_24h = EXCLUDED.high_24h,
    low_24h = EXCLUDED.low_24h,
    price_change_1h = EXCLUDED.price_change_1h,
    price_change_24h = EXCLUDED.price_change_24h,
    price_change_7d = EXCLUDED.price_change_7d,
    price_change_30d = EXCLUDED.price_change_30d,
    ath = EXCLUDED.ath,
    ath_change_percentage = EXCLUDED.ath_change_percentage,
    market_cap_rank = EXCLUDED.market_cap_rank,
    volatility_score = EXCLUDED.volatility_score,
    sparkline = EXCLUDED.sparkline,
    extracted_at = EXCLUDED.extracted_at;
