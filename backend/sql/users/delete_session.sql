-- Log out (or an expired token)
DELETE FROM user_sessions WHERE token_hash = %s;
