-- AI news agent (SQLite fallback) - same tables as schema.sql
CREATE TABLE IF NOT EXISTS news_articles (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT,
    link TEXT,
    published_at TEXT,
    first_seen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles(published_at);
CREATE TABLE IF NOT EXISTS agent_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    analyzed_at TEXT NOT NULL,
    triggered_by TEXT,
    model TEXT,
    sentiment TEXT,
    crash_risk INTEGER,
    expected_market_move_pct REAL,
    horizon_hours INTEGER,
    confidence REAL,
    action TEXT NOT NULL,
    command_id TEXT,
    headlines_read INTEGER,
    new_headlines INTEGER,
    summary TEXT,
    affected_coins TEXT,
    key_events TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_analyses_time ON agent_analyses(analyzed_at);
