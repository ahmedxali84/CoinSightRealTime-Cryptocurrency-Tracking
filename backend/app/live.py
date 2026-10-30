"""
Live price feed - Binance public WebSocket (no API key).

`!miniTicker@arr` pushes every USDT pair that changed, once per second.
CoinGecko stays the source of truth for everything else; this only makes
prices tick in real time.
"""

import asyncio
import json
import time

import websockets

from .config import logger

STREAM_URLS = (
    "wss://stream.binance.com:9443/ws/!miniTicker@arr",
    "wss://data-stream.binance.vision/ws/!miniTicker@arr",
)
STALE_AFTER_SECONDS = 10
# A live price further than this from CoinGecko's is treated as a different coin with the same ticker
MAX_DEVIATION = 0.2


class LiveFeed:
    def __init__(self):
        self.tickers = {}  # base symbol (e.g. "BTC") -> latest ticker
        self.last_message = 0.0

    @property
    def connected(self):
        return time.time() - self.last_message < STALE_AFTER_SECONDS

    async def run(self):
        attempt, backoff = 0, 1
        while True:
            url = STREAM_URLS[attempt % len(STREAM_URLS)]
            try:
                async with websockets.connect(url, open_timeout=10, ping_interval=20) as ws:
                    logger.info(f"Live feed connected ({url})")
                    backoff = 1
                    async for raw in ws:
                        self._ingest(json.loads(raw))
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.warning(f"Live feed error ({url}): {e}")
            attempt += 1
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 30)

    def _ingest(self, messages):
        for m in messages:
            pair = m.get("s", "")
            if not pair.endswith("USDT"):
                continue
            close, open_ = float(m["c"]), float(m["o"])
            self.tickers[pair[:-4]] = {
                "price": close,
                "high_24h": float(m["h"]),
                "low_24h": float(m["l"]),
                "change_24h": (close / open_ - 1) * 100 if open_ else 0.0,
                "ts": m["E"],
            }
        self.last_message = time.time()

    @staticmethod
    def build_mapping(coins):
        """coin_id -> (ticker symbol, CoinGecko reference price); first (largest) coin wins a shared symbol"""
        mapping, taken = {}, set()
        for coin in sorted(coins, key=lambda c: c.get("market_cap_rank") or 999):
            symbol = (coin.get("symbol") or "").upper()
            if symbol and symbol not in taken:
                taken.add(symbol)
                mapping[coin["coin_id"]] = (symbol, coin.get("current_price") or 0)
        return mapping

    def snapshot(self, mapping):
        prices = {}
        for coin_id, (symbol, reference) in mapping.items():
            ticker = self.tickers.get(symbol)
            if not ticker or reference <= 0:
                continue
            if abs(ticker["price"] / reference - 1) > MAX_DEVIATION:
                continue
            prices[coin_id] = ticker
        return prices
