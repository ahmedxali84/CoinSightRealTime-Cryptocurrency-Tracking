-- Per-user limits: how many holdings and alerts a user already has
SELECT
    (SELECT COUNT(*) FROM portfolio_holdings WHERE user_id = %s),
    (SELECT COUNT(*) FROM price_alerts WHERE user_id = %s);
