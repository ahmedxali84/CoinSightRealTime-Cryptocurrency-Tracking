"""
CoinGecko API client + data processor (Extract & Transform)
"""

import json
import threading
from datetime import datetime, timedelta

import pandas as pd
import requests

from .config import Config, logger


class CoinGeckoAPI:
    """Handles all API interactions"""

    def __init__(self):
        self.session = requests.Session()
        self.cache = {}
        self.cache_lock = threading.Lock()
        self.last_error = None

    def get_top_coins(self):
        """Fetch top 100 coins"""
        try:
            logger.info("Fetching from CoinGecko...")
            response = self.session.get(Config.COINGECKO_API, params=Config.API_PARAMS, timeout=15)
            response.raise_for_status()
            data = response.json()
            logger.info(f"Got {len(data)} coins")
            self.save_raw_data(data)
            return data
        except Exception as e:
            logger.error(f"API error: {e}")
            return None

    def get_historical_data(self, coin_id, days=30):
        """Get historical OHLC + volume data (cached for 5 minutes)"""
        cache_key = f"{coin_id}_{days}"
        with self.cache_lock:
            cached = self.cache.get(cache_key)
        if cached and datetime.now() - cached["time"] < timedelta(minutes=Config.HISTORICAL_CACHE_MINUTES):
            return cached["data"].copy()

        try:
            url = Config.COINGECKO_HISTORICAL.format(coin_id)
            response = self.session.get(url, params={"vs_currency": "usd", "days": days}, timeout=10)
            response.raise_for_status()
            data = response.json()

            # CoinGecko returns 5-min points for 1 day, hourly up to 90 days, daily beyond.
            # Each candle needs several points, so candles are coarser than the source data.
            rule = "1h" if days <= 1 else "4h" if days <= 30 else "1D"

            df = pd.DataFrame(data["prices"], columns=["timestamp", "price"])
            df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
            df.set_index("timestamp", inplace=True)
            ohlc = df["price"].resample(rule).ohlc().dropna()

            if data.get("total_volumes"):
                vol_df = pd.DataFrame(data["total_volumes"], columns=["timestamp", "volume"])
                vol_df["timestamp"] = pd.to_datetime(vol_df["timestamp"], unit="ms")
                vol_df.set_index("timestamp", inplace=True)
                ohlc["volume"] = vol_df["volume"].resample(rule).sum()

            with self.cache_lock:
                self.cache[cache_key] = {"time": datetime.now(), "data": ohlc}
            self.last_error = None
            return ohlc.copy()
        except Exception as e:
            self.last_error = str(e)
            logger.error(f"Historical error ({coin_id}): {e}")
            # Rate-limited or offline: stale candles beat an empty chart
            return cached["data"].copy() if cached else None

    def save_raw_data(self, data):
        """Save raw API data for logging, keeping only the newest RAW_DATA_KEEP files"""
        try:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            with open(Config.RAW_DATA_DIR / f"raw_{timestamp}.json", "w", encoding="utf-8") as f:
                json.dump(data, f)
            for old in sorted(Config.RAW_DATA_DIR.glob("raw_*.json"))[:-Config.RAW_DATA_KEEP]:
                old.unlink(missing_ok=True)
        except Exception as e:
            logger.error(f"Failed to save raw data: {e}")


def num(value, default=0.0):
    """None/NaN/garbage -> default"""
    try:
        value = float(value)
        return default if pd.isna(value) else value
    except (TypeError, ValueError):
        return default


class DataProcessor:
    """Transforms and cleans data - HANDLES ALL MISSING VALUES"""

    def process(self, raw_data):
        if not raw_data:
            return []

        processed = []
        timestamp = datetime.now().isoformat()

        for coin in raw_data:
            try:
                coin_id = str(coin.get("id") or "")
                if not coin_id:
                    continue

                symbol = str(coin.get("symbol") or "").upper() or "UNKNOWN"
                name = str(coin.get("name") or "") or "Unknown"

                # Numeric fields - replace None/NaN with safe defaults
                current_price = num(coin.get("current_price"))
                market_cap = int(num(coin.get("market_cap")))
                volume = int(num(coin.get("total_volume")))
                price_change_24h = num(coin.get("price_change_percentage_24h_in_currency", coin.get("price_change_percentage_24h")))
                market_cap_rank = int(coin.get("market_cap_rank") or 999)

                # Feature engineering: volatility score
                volatility = abs(price_change_24h) * volume / 1_000_000

                sparkline = [
                    float(p) for p in (coin.get("sparkline_in_7d") or {}).get("price") or []
                    if p is not None and not pd.isna(p)
                ]

                processed.append({
                    "coin_id": coin_id,
                    "symbol": symbol,
                    "name": name,
                    "image": coin.get("image") or "",
                    "current_price": current_price,
                    "market_cap": market_cap,
                    "total_volume": volume,
                    "high_24h": num(coin.get("high_24h"), current_price),
                    "low_24h": num(coin.get("low_24h"), current_price),
                    "price_change_1h": num(coin.get("price_change_percentage_1h_in_currency")),
                    "price_change_24h": price_change_24h,
                    "price_change_7d": num(coin.get("price_change_percentage_7d_in_currency")),
                    "price_change_30d": num(coin.get("price_change_percentage_30d_in_currency")),
                    "ath": num(coin.get("ath")),
                    "ath_change_percentage": num(coin.get("ath_change_percentage")),
                    "market_cap_rank": market_cap_rank,
                    "volatility_score": volatility,
                    "sparkline": sparkline,
                    "extracted_at": timestamp,
                })
            except Exception as e:
                logger.warning(f"Skipped {coin.get('name', 'unknown')}: {e}")

        logger.info(f"Processed {len(processed)} coins")
        return processed
