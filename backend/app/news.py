"""
Crypto news headlines from public RSS feeds (no API key).
"""

import hashlib
import html
import re
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

import requests

from .config import logger

FEEDS = {
    "CoinDesk": "https://www.coindesk.com/arc/outboundfeeds/rss/",
    "Cointelegraph": "https://cointelegraph.com/rss",
    "Decrypt": "https://decrypt.co/feed",
}
HEADERS = {"User-Agent": "Mozilla/5.0 (CoinSight news reader)"}
TAG_RE = re.compile(r"<[^>]+>")


def _clean(text, limit):
    text = html.unescape(TAG_RE.sub(" ", text or ""))
    return " ".join(text.split())[:limit]


def fetch_news(per_feed=15):
    """Newest headlines across all feeds, newest first"""
    items = []
    for source, url in FEEDS.items():
        try:
            response = requests.get(url, headers=HEADERS, timeout=15)
            response.raise_for_status()
            root = ET.fromstring(response.content)
            for item in root.iter("item"):
                title = _clean(item.findtext("title"), 220)
                if not title:
                    continue
                try:
                    published = parsedate_to_datetime(item.findtext("pubDate") or "").isoformat()
                except (TypeError, ValueError):
                    published = None
                link = (item.findtext("link") or "").strip()
                items.append({
                    "id": hashlib.sha1((link or title).encode()).hexdigest()[:16],
                    "source": source,
                    "title": title,
                    "summary": _clean(item.findtext("description"), 300),
                    "link": link,
                    "published": published,
                })
                if sum(1 for i in items if i["source"] == source) >= per_feed:
                    break
        except Exception as e:
            logger.warning(f"News feed failed ({source}): {e}")
    items.sort(key=lambda i: i["published"] or "", reverse=True)
    return items
