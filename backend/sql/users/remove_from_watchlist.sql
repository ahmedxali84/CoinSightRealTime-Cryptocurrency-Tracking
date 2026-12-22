-- Unstar a coin
DELETE FROM user_watchlist WHERE user_id = %s AND coin_id = %s;
