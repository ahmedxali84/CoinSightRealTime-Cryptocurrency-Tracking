-- Sign up: new user, returns its id. Email is lowercased by the app before this runs.
INSERT INTO users (name, email, password_hash, last_login_at)
VALUES (%s, %s, %s, %s)
RETURNING id;
