"""
User accounts - signup, login, sessions, watchlist
Stored in the same database as the market data (PostgreSQL, or SQLite as fallback).
Tables: users, user_sessions, user_watchlist (links users to crypto_market coins).
All queries are in backend/sql/users/*.sql. The schema there also creates portfolio_holdings and price_alerts.
Passwords: PBKDF2-SHA256 with a random salt (Python stdlib, no extra dependency).
Sessions: random bearer token; only its SHA-256 is stored, so a database leak gives no usable tokens.
"""

import hashlib
import hmac
import re
import secrets
import time
from datetime import datetime, timezone

from .config import logger
from .sqlstore import SqlStore, StoreError

PBKDF2_ITERATIONS = 600_000
SESSION_SECONDS = 30 * 24 * 3600
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 8
MAX_PASSWORD = 256
MAX_NAME = 60

QUERIES = (
    "create_user", "get_user_by_email", "update_last_login", "create_session", "delete_expired_sessions",
    "get_session_user", "delete_session", "get_watchlist", "add_to_watchlist", "remove_from_watchlist",
)


# Kept as a name of its own for the auth endpoints
AuthError = StoreError


def hash_password(password, salt=None, iterations=PBKDF2_ITERATIONS):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), iterations).hex()
    return f"pbkdf2_sha256${iterations}${salt}${digest}"


def verify_password(password, stored):
    try:
        _algo, iterations, salt, _digest = stored.split("$")
        candidate = hash_password(password, salt, int(iterations))
    except (ValueError, AttributeError):
        return False
    return hmac.compare_digest(candidate, stored)


# Compared against when the email is unknown, so both cases take the same time
_DUMMY_HASH = hash_password(secrets.token_hex(8))


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _now_iso():
    return datetime.now(timezone.utc).isoformat()


class AuthStore(SqlStore):
    """Users, sessions and watchlists in the app database (creates every table in sql/users/schema.sql)"""

    folder = "users"
    queries = QUERIES

    def __init__(self, db):
        super().__init__(db)
        logger.info("User tables ready")

    def _new_session(self, cur, user_id):
        token = secrets.token_urlsafe(32)
        cur.execute(self.sql["create_session"], (_token_hash(token), user_id, int(time.time()) + SESSION_SECONDS))
        cur.execute(self.sql["delete_expired_sessions"], (user_id, int(time.time())))
        return token

    def signup(self, name, email, password):
        name = (name or "").strip()
        email = (email or "").strip().lower()
        password = password or ""
        if not name or len(name) > MAX_NAME:
            raise AuthError(f"Name is required (max {MAX_NAME} characters)")
        if not EMAIL_RE.match(email) or len(email) > 254:
            raise AuthError("Enter a valid email address")
        if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
            raise AuthError(f"Password must be at least {MIN_PASSWORD} characters")

        password_hash = hash_password(password)
        try:
            with self._cursor() as cur:
                cur.execute(self.sql["create_user"], (name, email, password_hash, _now_iso()))
                user_id = cur.fetchone()[0]
                token = self._new_session(cur, user_id)
        except Exception as e:
            if type(e).__name__ in ("IntegrityError", "UniqueViolation"):
                raise AuthError("An account with this email already exists - log in instead", 409) from e
            raise
        logger.info(f"New user signed up (id {user_id})")
        return token, {"id": user_id, "name": name, "email": email}

    def login(self, email, password):
        email = (email or "").strip().lower()
        with self._cursor() as cur:
            cur.execute(self.sql["get_user_by_email"], (email,))
            row = cur.fetchone()
            if not row:
                verify_password(password or "", _DUMMY_HASH)
                raise AuthError("Wrong email or password", 401)
            user_id, name, email, stored = row
            if not verify_password(password or "", stored):
                raise AuthError("Wrong email or password", 401)
            cur.execute(self.sql["update_last_login"], (_now_iso(), user_id))
            token = self._new_session(cur, user_id)
        return token, {"id": user_id, "name": name, "email": email}

    def user_for_token(self, token):
        if not token:
            return None
        with self._cursor() as cur:
            cur.execute(self.sql["get_session_user"], (_token_hash(token),))
            row = cur.fetchone()
            if not row:
                return None
            user_id, name, email, expires_at = row
            if expires_at < time.time():
                cur.execute(self.sql["delete_session"], (_token_hash(token),))
                return None
        return {"id": user_id, "name": name, "email": email}

    def logout(self, token):
        if not token:
            return
        with self._cursor() as cur:
            cur.execute(self.sql["delete_session"], (_token_hash(token),))

    def watchlist(self, user_id):
        """Starred coins with their latest market data, newest first"""
        return self.query("get_watchlist", (user_id,))

    def add_to_watchlist(self, user_id, coin_id):
        """Caller checks the coin exists (SQLite does not enforce the foreign key)"""
        try:
            with self._cursor() as cur:
                cur.execute(self.sql["add_to_watchlist"], (user_id, coin_id))
        except Exception as e:
            if type(e).__name__ in ("IntegrityError", "ForeignKeyViolation"):
                raise AuthError("Unknown coin", 404) from e
            raise

    def remove_from_watchlist(self, user_id, coin_id):
        with self._cursor() as cur:
            cur.execute(self.sql["remove_from_watchlist"], (user_id, coin_id))
