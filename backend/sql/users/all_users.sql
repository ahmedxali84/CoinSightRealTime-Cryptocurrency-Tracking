-- Admin / pgAdmin: every user with their session and watchlist counts. Run by hand, not used by the app.
SELECT
    u.id, u.name, u.email, u.created_at, u.last_login_at,
    (SELECT COUNT(*) FROM user_sessions s WHERE s.user_id = u.id) AS sessions,
    (SELECT COUNT(*) FROM user_watchlist w WHERE w.user_id = u.id) AS watchlist_coins,
    (SELECT COUNT(*) FROM portfolio_holdings h WHERE h.user_id = u.id) AS holdings,
    (SELECT COUNT(*) FROM price_alerts a WHERE a.user_id = u.id) AS alerts
FROM users u
ORDER BY u.created_at DESC;
