-- Log in: find the account (password is checked in Python against password_hash)
SELECT id, name, email, password_hash
FROM users
WHERE email = %s;
