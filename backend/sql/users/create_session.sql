-- New login session (only the SHA-256 of the token is stored)
INSERT INTO user_sessions (token_hash, user_id, expires_at)
VALUES (%s, %s, %s);
