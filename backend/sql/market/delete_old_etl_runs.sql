-- Retention: drop run logs older than the cutoff (HISTORY_KEEP_DAYS)
DELETE FROM etl_runs WHERE started_at < %s;
