-- Save a headline (kept once, the first time it is seen)
INSERT INTO news_articles (id, source, title, summary, link, published_at, first_seen_at)
VALUES (%s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (id) DO NOTHING;
