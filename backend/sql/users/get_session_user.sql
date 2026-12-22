-- Who is logged in with this token? (users <-> user_sessions)
SELECT u.id, u.name, u.email, s.expires_at
FROM user_sessions s
JOIN users u ON u.id = s.user_id
WHERE s.token_hash = %s;
