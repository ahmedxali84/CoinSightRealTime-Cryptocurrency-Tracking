"""
History tables filled by the background jobs
- MarketHistory: etl_runs + coin_price_history (sql/market/), written after every ETL run
- AgentRecords: news_articles + agent_analyses (sql/agent/), written after every agent analysis
"""

import json
import math
from datetime import timedelta

from .config import Config, logger
from .sqlstore import SqlStore, now_utc


class MarketHistory(SqlStore):
    folder = "market"
    queries = (
        "insert_etl_run", "insert_price_history", "delete_old_price_history", "delete_old_etl_runs",
        "get_price_history", "get_etl_runs",
    )

    def __init__(self, db):
        super().__init__(db)
        logger.info(f"Market history tables ready (keeping {Config.HISTORY_KEEP_DAYS} days)")

    def record_run(self, triggered_by, started, coins, error):
        """Log the run; on success also snapshot every coin's price. One transaction. Returns the run id."""
        finished = now_utc()
        status = "success" if coins else "failed"
        stamp = finished.isoformat()
        with self._cursor() as cur:
            cur.execute(
                self.sql["insert_etl_run"],
                (
                    triggered_by, status, started.isoformat(), stamp,
                    int((finished - started).total_seconds() * 1000),
                    len(coins or []), None if coins else (error or "unknown error"),
                ),
            )
            run_id = cur.fetchone()[0]
            if coins:
                cur.executemany(
                    self.sql["insert_price_history"],
                    [
                        (
                            c["coin_id"], run_id, c.get("current_price"), _int(c.get("market_cap")),
                            _int(c.get("total_volume")), c.get("price_change_24h"), stamp,
                        )
                        for c in coins
                    ],
                )
            cutoff = (finished - timedelta(days=Config.HISTORY_KEEP_DAYS)).isoformat()
            cur.execute(self.sql["delete_old_price_history"], (cutoff,))
            cur.execute(self.sql["delete_old_etl_runs"], (cutoff,))
        return run_id

    def price_history(self, coin_id, hours):
        since = (now_utc() - timedelta(hours=hours)).isoformat()
        return self.query("get_price_history", (coin_id, since))

    def etl_runs(self, limit):
        return self.query("get_etl_runs", (limit,))


class AgentRecords(SqlStore):
    folder = "agent"
    queries = ("insert_news", "insert_analysis", "get_news", "get_analyses")
    json_columns = ("affected_coins", "key_events")

    def __init__(self, db):
        super().__init__(db)
        logger.info("Agent history tables ready")

    def record_cycle(self, news, new_count, analysis, triggered_by, action, command_id):
        """Save the headlines read and the analysis made from them. One transaction."""
        seen = now_utc().isoformat()
        with self._cursor() as cur:
            cur.executemany(
                self.sql["insert_news"],
                [
                    (n["id"], n["source"], n["title"], n.get("summary"), n.get("link"), n.get("published"), seen)
                    for n in news
                ],
            )
            cur.execute(
                self.sql["insert_analysis"],
                (
                    analysis["time"], triggered_by, analysis.get("model"), analysis.get("sentiment"),
                    analysis.get("crash_risk"), analysis.get("expected_market_move_pct"),
                    analysis.get("horizon_hours"), analysis.get("confidence"), action, command_id,
                    len(news), new_count, analysis.get("summary"),
                    json.dumps(analysis.get("affected_coins") or []),
                    json.dumps(analysis.get("key_events") or []),
                ),
            )

    def news(self, limit):
        return self.query("get_news", (limit,))

    def analyses(self, limit):
        return self.query("get_analyses", (limit,))


def _int(value):
    """BIGINT columns: CoinGecko sometimes sends floats or nothing"""
    try:
        return int(value) if value is not None and math.isfinite(float(value)) else None
    except (TypeError, ValueError):
        return None
