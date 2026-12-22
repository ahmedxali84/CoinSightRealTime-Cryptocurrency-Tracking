-- Latest stored headlines
SELECT id, source, title, summary, link, published_at, first_seen_at
FROM news_articles
ORDER BY COALESCE(published_at, first_seen_at) DESC
LIMIT %s;
