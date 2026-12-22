-- Housekeeping on every login: drop this user's expired sessions
DELETE FROM user_sessions WHERE user_id = %s AND expires_at < %s;
