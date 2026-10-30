"""
Investment signals - a transparent, rule-based score (0-100) per coin.

Inputs come from the markets snapshot (7d hourly sparkline + % changes), so
scoring all 100 coins needs no extra API calls. This is a technical-analysis
screen, not financial advice; the reasons list explains every point awarded.
"""

import numpy as np
import pandas as pd

from .analysis import TechnicalIndicators
from .predictor import forecast

STABLECOINS = {
    "USDT", "USDC", "DAI", "FDUSD", "TUSD", "USDE", "USDS", "PYUSD", "USD1", "BUSD",
    "USDD", "FRAX", "GHO", "RLUSD", "USDX", "USDB", "USD0", "SUSDE", "SUSDS", "USDTB",
    "USDG", "BFUSD", "USDF", "EURC", "USDO", "USYC", "BUIDL", "USTB", "OUSG",
}


def _clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _is_stable(coin, daily_vol):
    # Known stablecoins, plus anything that barely moves (pegged / tokenized fund assets)
    return coin["symbol"].upper() in STABLECOINS or daily_vol < 0.5


def _signal(score):
    if score >= 70:
        return "Strong Buy"
    if score >= 58:
        return "Buy"
    if score >= 42:
        return "Hold"
    if score >= 30:
        return "Sell"
    return "Strong Sell"


def evaluate(coin, news=None):
    """
    Score one coin -> dict of indicators, 24h forecast, score, signal, reasons.
    news: optional {"move_24h": %, "crash_risk": %} from the news agent's active command.
    """
    spark = [p for p in coin.get("sparkline") or [] if p and p > 0]
    price = coin["current_price"]

    base = {
        "coin_id": coin["coin_id"],
        "name": coin["name"],
        "symbol": coin["symbol"],
        "image": coin.get("image") or "",
        "current_price": price,
        "market_cap": coin["market_cap"],
        "market_cap_rank": coin["market_cap_rank"],
        "price_change_24h": coin["price_change_24h"],
        "price_change_7d": coin.get("price_change_7d", 0.0),
        "price_change_30d": coin.get("price_change_30d", 0.0),
    }

    if len(spark) < 48:
        return {**base, "category": "Unknown", "score": None, "signal": "N/A", "risk": "Unknown",
                "rsi": None, "daily_volatility": None, "trend": "Unknown", "forecast_24h": None,
                "reasons": ["Not enough recent price history to score"]}

    series = pd.Series(spark)
    log_ret = np.diff(np.log(spark))
    daily_vol = float(np.std(log_ret) * np.sqrt(24) * 100)
    rsi = float(TechnicalIndicators.calculate_rsi(series).iloc[-1])
    sma_24h = float(series.iloc[-24:].mean())
    sma_7d = float(series.mean())
    f24 = forecast(spark, 24)

    if _is_stable(coin, daily_vol):
        return {**base, "category": "Stablecoin", "score": None, "signal": "N/A", "risk": "Low",
                "rsi": rsi, "daily_volatility": daily_vol, "trend": "Flat",
                "forecast_24h": _short_forecast(f24),
                "reasons": ["Stablecoin / pegged asset - price barely moves, no growth potential"]}

    score = 50.0
    reasons = []

    # Trend: price vs 24h and 7d moving averages
    if price > sma_24h > sma_7d:
        score += 12
        trend = "Uptrend"
        reasons.append("Price above its 24h and 7d averages (uptrend)")
    elif price < sma_24h < sma_7d:
        score -= 12
        trend = "Downtrend"
        reasons.append("Price below its 24h and 7d averages (downtrend)")
    elif price > sma_7d:
        score += 5
        trend = "Recovering"
        reasons.append("Price above its 7d average")
    else:
        score -= 5
        trend = "Weakening"
        reasons.append("Price below its 7d average")

    # Momentum
    ch7, ch30 = base["price_change_7d"], base["price_change_30d"]
    score += _clamp(ch7, -20, 20) * 0.5
    score += _clamp(ch30, -40, 40) * 0.15
    if ch7 >= 5:
        reasons.append(f"Strong 7d momentum ({ch7:+.1f}%)")
    elif ch7 <= -5:
        reasons.append(f"Weak 7d momentum ({ch7:+.1f}%)")

    # RSI (hourly, 14 periods)
    if rsi < 30:
        score += 10
        reasons.append(f"RSI {rsi:.0f} - oversold, rebound possible")
    elif rsi < 45:
        score += 3
    elif rsi > 70:
        score -= 10
        reasons.append(f"RSI {rsi:.0f} - overbought, pullback risk")

    # Model forecast for the next 24h - only counted if it beat the naive baseline in backtest
    bt = f24["backtest"] if f24 else None
    if f24 and bt and bt["mape"] <= bt["naive_mape"]:
        fc = f24["predicted_change"]
        score += _clamp(fc * 2, -10, 10)
        if abs(fc) >= 1:
            reasons.append(f"Model forecasts {fc:+.1f}% over the next 24h")

    # News agent: expected move still to come in the next 24h
    if news and abs(news["move_24h"]) >= 0.5:
        score += _clamp(news["move_24h"] * 1.5, -15, 15)
        reasons.append(f"AI news agent expects {news['move_24h']:+.1f}% in the next 24h (crash risk {news['crash_risk']}%)")

    # Liquidity
    turnover = coin["total_volume"] / coin["market_cap"] if coin["market_cap"] else 0
    if turnover > 0.1:
        score += 4
        reasons.append("High trading activity relative to its size")
    elif turnover < 0.01:
        score -= 6
        reasons.append("Low liquidity - harder to buy/sell")

    # Size / stability
    if coin["market_cap_rank"] <= 20:
        score += 3
        reasons.append("Top-20 coin by market cap")

    # Risk
    if daily_vol < 2.5:
        risk = "Low"
    elif daily_vol < 6:
        risk = "Medium"
    else:
        risk = "High"
        score -= 5
        reasons.append(f"Very volatile (~{daily_vol:.1f}% daily swings)")

    score = round(_clamp(score, 0, 100), 1)
    return {**base, "category": "Crypto", "score": score, "signal": _signal(score), "risk": risk,
            "rsi": rsi, "daily_volatility": daily_vol, "trend": trend,
            "forecast_24h": _short_forecast(f24), "news_move_24h": news["move_24h"] if news else None,
            "reasons": reasons}


def _short_forecast(f):
    if not f:
        return None
    return {k: f[k] for k in ("predicted_price", "predicted_change", "low", "high")} | {"backtest": f["backtest"]}


def evaluate_all(coins, news_for=None):
    """news_for: optional callable coin -> news dict (see evaluate)"""
    results = [evaluate(c, news_for(c) if news_for else None) for c in coins]
    # Scored coins first (best score on top), then unscored ones by market cap
    return sorted(results, key=lambda r: (r["score"] is None, -(r["score"] or 0), r["market_cap_rank"]))
