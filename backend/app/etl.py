"""
ETL pipeline + background scheduler
"""

import threading
import time
from datetime import datetime

from .coingecko import CoinGeckoAPI, DataProcessor
from .config import Config, logger


class ETLPipeline:
    """Orchestrates Extract -> Transform -> Load"""

    def __init__(self, api: CoinGeckoAPI, db):
        self.api = api
        self.processor = DataProcessor()
        self.db = db
        self.lock = threading.Lock()
        self.last_run = None
        self.last_success = None
        self.last_error = None

    def run(self):
        # Skip if another run (scheduler or manual sync) is in progress
        if not self.lock.acquire(blocking=False):
            logger.info("ETL already running - skipped")
            return False
        try:
            logger.info("=" * 60)
            logger.info("STARTING ETL PIPELINE")
            start = time.time()
            self.last_run = datetime.now().isoformat()

            raw_data = self.api.get_top_coins()
            if not raw_data:
                self.last_error = "Extraction failed (CoinGecko unreachable or rate-limited)"
                logger.error(self.last_error)
                return False

            transformed = self.processor.process(raw_data)
            if not transformed:
                self.last_error = "Transformation produced no rows"
                logger.error(self.last_error)
                return False

            if not self.db.save_coins(transformed):
                self.last_error = "Load failed (database error)"
                logger.error(self.last_error)
                return False

            self.last_success = datetime.now().isoformat()
            self.last_error = None
            logger.info(f"ETL COMPLETED in {time.time() - start:.2f}s")
            return True
        except Exception as e:
            self.last_error = str(e)
            logger.error(f"ETL failed: {e}")
            return False
        finally:
            self.lock.release()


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
            self.etl.run()
            self.stop_event.wait(Config.ETL_INTERVAL_SECONDS)

    def stop(self):
        self.stop_event.set()
        if self.thread:
            self.thread.join(timeout=5)
        logger.info("Scheduler stopped")
