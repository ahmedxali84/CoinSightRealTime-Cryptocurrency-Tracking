"""
Application configuration (read from environment / backend/.env)
"""

import os
import logging
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Config:
    # Database: PostgreSQL if DATABASE_URL is set, otherwise local SQLite
    DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
    SQLITE_PATH = os.getenv("SQLITE_PATH", str(BASE_DIR / "crypto.db"))

    # CoinGecko API
    COINGECKO_API = "https://api.coingecko.com/api/v3/coins/markets"
    COINGECKO_HISTORICAL = "https://api.coingecko.com/api/v3/coins/{}/market_chart"

    # API Parameters
    API_PARAMS = {
        "vs_currency": "usd",
        "order": "market_cap_desc",
        "per_page": 100,
        "page": 1,
        # 7 days of hourly prices, used for signals and 24h forecasts.
        # Lowercase string: requests would send Python True as "True", which CoinGecko ignores
        "sparkline": "true",
        "price_change_percentage": "1h,24h,7d,30d",
    }

    # ETL Settings - CoinGecko refreshes market data about once a minute
    ETL_INTERVAL_SECONDS = int(os.getenv("ETL_INTERVAL_SECONDS", "60"))
    HISTORICAL_CACHE_MINUTES = 5
    RAW_DATA_KEEP = 30  # newest raw API snapshots kept on disk
    # coin_price_history and etl_runs rows older than this are deleted (~144k price rows a day)
    HISTORY_KEEP_DAYS = int(os.getenv("HISTORY_KEEP_DAYS", "30"))

    # CORS
    FRONTEND_ORIGINS = [
        o.strip()
        for o in os.getenv("FRONTEND_ORIGINS", "http://localhost:3000").split(",")
        if o.strip()
    ]

    # File paths
    RAW_DATA_DIR = BASE_DIR / "raw_data"
    LOG_FILE = BASE_DIR / "crypto_etl.log"


Config.RAW_DATA_DIR.mkdir(exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    handlers=[
        logging.FileHandler(Config.LOG_FILE, encoding="utf-8"),
        logging.StreamHandler(),
    ],
)
logger = logging.getLogger("CryptoPlatform")
