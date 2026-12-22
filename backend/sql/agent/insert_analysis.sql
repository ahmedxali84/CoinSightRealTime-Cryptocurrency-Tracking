-- Save one LLM analysis and the action taken
INSERT INTO agent_analyses (
    analyzed_at, triggered_by, model, sentiment, crash_risk, expected_market_move_pct,
    horizon_hours, confidence, action, command_id, headlines_read, new_headlines,
    summary, affected_coins, key_events
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s);
