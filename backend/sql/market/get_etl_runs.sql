-- Latest ETL runs, newest first
SELECT id, triggered_by, status, started_at, finished_at, duration_ms, coins_saved, error
FROM etl_runs
ORDER BY started_at DESC
LIMIT %s;
