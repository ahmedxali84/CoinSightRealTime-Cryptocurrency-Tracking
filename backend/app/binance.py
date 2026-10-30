"""
Binance public REST klines (no API key) - real OHLCV candles for chart history.

Binance's limits are far higher than CoinGecko's free tier, so candle history
comes from here whenever the coin trades as <SYMBOL>USDT; CoinGecko is the fallback.
"""

import threading
import time

import pandas as pd
import requests

from .config import logger

HOSTS = ("https://api.binance.com", "https://data-api.binance.vision")
CACHE_SECONDS = 60

# chart days -> (kline interval, number of candles)
INTERVALS = {
    1: ("15m", 96),
    7: ("1h", 168),
    14: ("2h", 168),
    30: ("4h", 180),
    90: ("1d", 90),
}


class BinanceKlines:
    def __init__(self):
        self.session = requests.Session()
        self.cache = {}
        self.lock = threading.Lock()

    def get_ohlc(self, symbol, days):
        """DataFrame indexed by timestamp with open/high/low/close/volume, or None"""
        if days not in INTERVALS:
            return None
        key = f"{symbol}_{days}"
        with self.lock:
            cached = self.cache.get(key)
        if cached and time.time() - cached[0] < CACHE_SECONDS:
            return cached[1].copy()

        interval, limit = INTERVALS[days]
        params = {"symbol": f"{symbol}USDT", "interval": interval, "limit": limit}
        for host in HOSTS:
            try:
                response = self.session.get(f"{host}/api/v3/klines", params=params, timeout=10)
                if response.status_code == 400:  # unknown symbol
                    return None
                response.raise_for_status()
                rows = response.json()
                if not rows:
                    return None
                df = pd.DataFrame(
                    [(r[0], float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[7])) for r in rows],
                    columns=["timestamp", "open", "high", "low", "close", "volume"],  # volume in USDT
                )
                df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
                df.set_index("timestamp", inplace=True)
                with self.lock:
                    self.cache[key] = (time.time(), df)
                return df.copy()
            except Exception as e:
                logger.warning(f"Binance klines error ({symbol}, {host}): {e}")
        return None
