-- Star a coin (no-op if it is already on the watchlist)
INSERT INTO user_watchlist (user_id, coin_id)
VALUES (%s, %s)
ON CONFLICT (user_id, coin_id) DO NOTHING;
