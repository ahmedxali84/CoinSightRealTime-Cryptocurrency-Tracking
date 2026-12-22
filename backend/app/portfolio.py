"""
Per-user portfolio and price alerts (tables portfolio_holdings and price_alerts, created by sql/users/schema.sql)
"""

import math

from .config import logger
from .sqlstore import SqlStore, StoreError, now_utc

MAX_HOLDINGS = 200
MAX_ALERTS = 50
MAX_NOTE = 200


def _number(value, label, allow_zero=False):
    try:
        x = float(value)
    except (TypeError, ValueError):
        raise StoreError(f"{label} must be a number") from None
    if not math.isfinite(x) or x < 0 or (x == 0 and not allow_zero):
        raise StoreError(f"{label} must be {'zero or more' if allow_zero else 'more than zero'}")
    return x


class PortfolioStore(SqlStore):
    folder = "users"
    queries = (
        "get_portfolio", "add_holding", "delete_holding",
        "get_alerts", "add_alert", "delete_alert", "check_price_alerts", "count_user_rows",
    )

    def __init__(self, db):
        # The tables are created by AuthStore (same sql/users/schema.sql)
        super().__init__(db, create_schema=False)

    def _counts(self, cur, user_id):
        cur.execute(self.sql["count_user_rows"], (user_id, user_id))
        return cur.fetchone()

    # ---------- portfolio ----------
    def portfolio(self, user_id):
        """Holdings with current value and profit/loss, plus totals"""
        holdings = self.query("get_portfolio", (user_id,))
        total_value = total_cost = 0.0
        for h in holdings:
            price = h["current_price"] or 0
            h["cost"] = h["quantity"] * h["buy_price"]
            h["value"] = h["quantity"] * price
            h["pnl"] = h["value"] - h["cost"]
            h["pnl_pct"] = h["pnl"] / h["cost"] * 100 if h["cost"] else None
            total_value += h["value"]
            total_cost += h["cost"]
        pnl = total_value - total_cost
        return {
            "holdings": holdings,
            "totals": {
                "value": total_value,
                "cost": total_cost,
                "pnl": pnl,
                "pnl_pct": pnl / total_cost * 100 if total_cost else None,
            },
        }

    def add_holding(self, user_id, coin_id, quantity, buy_price, note=None):
        quantity = _number(quantity, "Quantity")
        buy_price = _number(buy_price, "Buy price", allow_zero=True)
        note = (note or "").strip()[:MAX_NOTE] or None
        with self._cursor() as cur:
            if self._counts(cur, user_id)[0] >= MAX_HOLDINGS:
                raise StoreError(f"You can keep up to {MAX_HOLDINGS} holdings")
            cur.execute(self.sql["add_holding"], (user_id, coin_id, quantity, buy_price, note, now_utc().isoformat()))
            return cur.fetchone()[0]  # read the RETURNING row so SQLite can commit

    def delete_holding(self, user_id, holding_id):
        with self._cursor() as cur:
            cur.execute(self.sql["delete_holding"], (holding_id, user_id))
            if cur.rowcount == 0:
                raise StoreError("Holding not found", 404)

    # ---------- alerts ----------
    def alerts(self, user_id):
        return self.query("get_alerts", (user_id,))

    def add_alert(self, user_id, coin_id, direction, target_price):
        if direction not in ("above", "below"):
            raise StoreError("direction must be 'above' or 'below'")
        target_price = _number(target_price, "Target price")
        with self._cursor() as cur:
            if self._counts(cur, user_id)[1] >= MAX_ALERTS:
                raise StoreError(f"You can keep up to {MAX_ALERTS} alerts - delete some old ones")
            cur.execute(self.sql["add_alert"], (user_id, coin_id, direction, target_price, now_utc().isoformat()))
            return cur.fetchone()[0]  # read the RETURNING row so SQLite can commit

    def delete_alert(self, user_id, alert_id):
        with self._cursor() as cur:
            cur.execute(self.sql["delete_alert"], (alert_id, user_id))
            if cur.rowcount == 0:
                raise StoreError("Alert not found", 404)

    def check_alerts(self):
        """Mark alerts whose target the latest prices crossed. Returns how many fired."""
        with self._cursor() as cur:
            cur.execute(self.sql["check_price_alerts"], (now_utc().isoformat(),))
            fired = cur.rowcount
        if fired:
            logger.info(f"{fired} price alert(s) triggered")
        return fired
