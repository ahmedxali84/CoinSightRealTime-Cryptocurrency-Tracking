-- Log in: remember when the user last logged in
UPDATE users SET last_login_at = %s WHERE id = %s;
