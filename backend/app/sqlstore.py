"""
Shared base for the stores whose queries live in backend/sql/<folder>/*.sql
Works on the app's PostgreSQL pool or the SQLite fallback (same DatabaseManager as the market data).
Queries are written with %s placeholders; SQLite gets ? instead.
Schema: <folder>/schema.sql (PostgreSQL) or <folder>/schema.sqlite.sql, run on startup (IF NOT EXISTS).
"""

import json
from contextlib import contextmanager
from datetime import date, datetime, timezone

from .database import SQL_DIR


def now_utc():
    return datetime.now(timezone.utc)


class StoreError(Exception):
    """Bad input or missing row - carries the HTTP status to answer with"""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class SqlStore:
    folder = ""
    queries = ()
    json_columns = ()

    def __init__(self, db, create_schema=True):
        self.store = db.store
        self.pg = db.backend == "postgres"
        folder = SQL_DIR / self.folder
        self.sql = {}
        for name in self.queries:
            text = (folder / f"{name}.sql").read_text(encoding="utf-8")
            self.sql[name] = text if self.pg else text.replace("%s", "?")
        if create_schema:
            schema = (folder / ("schema.sql" if self.pg else "schema.sqlite.sql")).read_text(encoding="utf-8")
            with self._cursor() as cur:
                if self.pg:
                    cur.execute(schema)
                else:
                    cur.executescript(schema)

    @contextmanager
    def _cursor(self):
        """Cursor in one transaction: commit on success, roll back on error"""
        if self.pg:
            with self.store._connect() as conn, conn.cursor() as cur:
                yield cur
        else:
            with self.store.lock:
                conn = self.store._connect()
                try:
                    with conn:
                        yield conn.cursor()
                finally:
                    conn.close()

    def _rows(self, cur):
        """Fetched rows as JSON-ready dicts (timestamps -> ISO strings, JSON columns parsed)"""
        cols = [d[0] for d in cur.description]
        rows = []
        for values in cur.fetchall():
            row = {}
            for col, value in zip(cols, values):
                if isinstance(value, (datetime, date)):
                    value = value.isoformat()
                elif col in self.json_columns and isinstance(value, str):
                    try:
                        value = json.loads(value)
                    except ValueError:
                        pass
                row[col] = value
            rows.append(row)
        return rows

    def query(self, name, params=()):
        with self._cursor() as cur:
            cur.execute(self.sql[name], params)
            return self._rows(cur)
