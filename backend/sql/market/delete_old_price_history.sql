-- Retention: drop snapshots older than the cutoff (HISTORY_KEEP_DAYS)
DELETE FROM coin_price_history WHERE recorded_at < %s;
