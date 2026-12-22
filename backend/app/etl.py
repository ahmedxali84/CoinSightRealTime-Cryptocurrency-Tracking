"""
ETL pipeline + background scheduler
"""

import threading
import time
from datetime import datetime, timezone

from .coingecko import CoinGeckoAPI, DataProcessor
from .config import Config, logger


class ETLPipeline:
    """Orchestrates Extract -> Transform -> Load"""

    def __init__(self, api: CoinGeckoAPI, db, history=None, alerts=None):
        self.api = api
        self.processor = DataProcessor()
        self.db = db
        self.history = history  # MarketHistory: etl_runs + coin_price_history
        self.alerts = alerts  # PortfolioStore: price alerts checked after each run
        self.lock = threading.Lock()
        self.last_run = None
        self.last_success = None
        self.last_error = None

    def run(self, triggered_by="manual"):
        # Skip if another run (scheduler or manual sync) is in progress
        if not self.lock.acquire(blocking=False):
            logger.info("ETL already running - skipped")
            return False
        started = datetime.now(timezone.utc)
        saved = None
        try:
            saved = self._extract_transform_load()
            return saved is not None
        except Exception as e:
            self.last_error = str(e)
            logger.error(f"ETL failed: {e}")
            return False
        finally:
            self._record(triggered_by, started, saved)
            self.lock.release()

    def _extract_transform_load(self):
        """Returns the saved coins, or None (with last_error set) on failure"""
        logger.info("=" * 60)
        logger.info("STARTING ETL PIPELINE")
        start = time.time()
        self.last_run = datetime.now().isoformat()

        raw_data = self.api.get_top_coins()
        if not raw_data:
            self.last_error = "Extraction failed (CoinGecko unreachable or rate-limited)"
            logger.error(self.last_error)
            return None

        transformed = self.processor.process(raw_data)
        if not transformed:
            self.last_error = "Transformation produced no rows"
            logger.error(self.last_error)
            return None

        if not self.db.save_coins(transformed):
            self.last_error = "Load failed (database error)"
            logger.error(self.last_error)
            return None

        self.last_success = datetime.now().isoformat()
        self.last_error = None
        logger.info(f"ETL COMPLETED in {time.time() - start:.2f}s")
        return transformed

    def _record(self, triggered_by, started, saved):
        """History and alerts never fail the ETL itself"""
        if self.history:
            try:
                self.history.record_run(triggered_by, started, saved, self.last_error)
            except Exception as e:
                logger.warning(f"ETL history not saved: {e}")
        if self.alerts and saved:
            try:
                self.alerts.check_alerts()
            except Exception as e:
                logger.warning(f"Price alerts not checked: {e}")


class SchedulerManager:
    """Runs the ETL every ETL_INTERVAL_SECONDS in a background thread"""

    def __init__(self, etl: ETLPipeline):
        self.etl = etl
        self.stop_event = threading.Event()
        self.thread = None

    def start(self):
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()
        logger.info(f"Scheduler started ({Config.ETL_INTERVAL_SECONDS}s intervals)")

    def _loop(self):
        while not self.stop_event.is_set():
            self.etl.run("scheduled")
            self.stop_event.wait(Config.ETL_INTERVAL_SECONDS)

    def stop(self):
        self.stop_event.set()
        if self.thread:
            self.thread.join(timeout=5)
        logger.info("Scheduler stopped")
