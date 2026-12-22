-- One price snapshot per coin (run once per coin, in the ETL run's transaction)
INSERT INTO coin_price_history (coin_id, etl_run_id, price, market_cap, total_volume, price_change_24h, recorded_at)
VALUES (%s, %s, %s, %s, %s, %s, %s);
