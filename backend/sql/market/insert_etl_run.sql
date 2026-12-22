-- Log one ETL run, returns its id
INSERT INTO etl_runs (triggered_by, status, started_at, finished_at, duration_ms, coins_saved, error)
VALUES (%s, %s, %s, %s, %s, %s, %s)
RETURNING id;
