-- AI news agent (PostgreSQL). Run automatically on startup (safe to re-run).

-- Every headline the agent has read (CoinDesk, Cointelegraph, Decrypt)
CREATE TABLE IF NOT EXISTS news_articles (
    id TEXT PRIMARY KEY,                 -- hash of the link (or title) from the feed
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT,
    link TEXT,
    published_at TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles(published_at);

-- Every LLM analysis and what the agent did with it
CREATE TABLE IF NOT EXISTS agent_analyses (
    id BIGSERIAL PRIMARY KEY,
    analyzed_at TIMESTAMPTZ NOT NULL,
    triggered_by TEXT,                   -- scheduled | manual | after_realized | after_expired
    model TEXT,
    sentiment TEXT,                      -- bearish | neutral | bullish
    crash_risk INTEGER,                  -- 0-100
    expected_market_move_pct DOUBLE PRECISION,
    horizon_hours INTEGER,
    confidence DOUBLE PRECISION,         -- 0-1
    action TEXT NOT NULL,                -- issued | withdrawn | no_action
    command_id TEXT,
    headlines_read INTEGER,
    new_headlines INTEGER,
    summary TEXT,
    affected_coins JSONB,
    key_events JSONB
);
CREATE INDEX IF NOT EXISTS idx_agent_analyses_time ON agent_analyses(analyzed_at);
