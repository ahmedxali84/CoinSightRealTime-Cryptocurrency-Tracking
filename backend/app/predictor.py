"""
Price forecasting - Holt's damped-trend exponential smoothing on log prices.

Pure numpy, fast enough to forecast all 100 coins on every ETL run.
Every forecast comes with a backtest against a naive "price stays the same"
baseline, so the UI can show how much the model is actually worth.
"""

import math

import numpy as np

# Small parameter grid; picked by one-step-ahead squared error
ALPHAS = (0.2, 0.4, 0.6, 0.8)
BETAS = (0.02, 0.1, 0.2)
PHIS = (0.9, 0.98)
Z_80 = 1.2816  # 80% prediction interval


def _holt(y, alpha, beta, phi):
    level, trend = y[0], y[1] - y[0]
    sse = 0.0
    residuals = []
    for value in y[1:]:
        pred = level + phi * trend
        err = value - pred
        residuals.append(err)
        sse += err * err
        new_level = alpha * value + (1 - alpha) * pred
        trend = beta * (new_level - level) + (1 - beta) * phi * trend
        level = new_level
    return sse, level, trend, residuals


def _fit(log_prices):
    best = None
    for a in ALPHAS:
        for b in BETAS:
            for p in PHIS:
                sse, level, trend, resid = _holt(log_prices, a, b, p)
                if best is None or sse < best[0]:
                    best = (sse, level, trend, resid, p)
    _, level, trend, resid, phi = best
    sigma = float(np.std(resid)) if len(resid) > 1 else 0.0
    return level, trend, phi, sigma


def _project(level, trend, phi, sigma, horizon):
    """Forecast path (log space) with 80% band for steps 1..horizon"""
    mean, low, high = [], [], []
    damp = 0.0
    for h in range(1, horizon + 1):
        damp += phi ** h
        m = level + damp * trend
        spread = Z_80 * sigma * math.sqrt(h)
        mean.append(m)
        low.append(m - spread)
        high.append(m + spread)
    return np.exp(mean), np.exp(low), np.exp(high)


def _backtest(prices, horizon):
    """Hold out the last `horizon` points, forecast them, compare with naive"""
    if len(prices) < horizon + 20:
        return None
    train, actual = prices[:-horizon], prices[-horizon:]
    level, trend, phi, sigma = _fit(np.log(train))
    pred, _, _ = _project(level, trend, phi, sigma, horizon)
    last = train[-1]
    mape = float(np.mean(np.abs(pred - actual) / actual) * 100)
    naive_mape = float(np.mean(np.abs(last - actual) / actual) * 100)
    direction_ok = bool(np.sign(pred[-1] - last) == np.sign(actual[-1] - last))
    return {"mape": mape, "naive_mape": naive_mape, "direction_correct": direction_ok}


def forecast(prices, horizon):
    """
    prices: 1-D sequence of positive prices at a fixed interval (oldest first)
    Returns None when there is not enough clean data.
    """
    prices = np.asarray([p for p in prices if p and p > 0], dtype=float)
    if len(prices) < 20:
        return None

    level, trend, phi, sigma = _fit(np.log(prices))
    mean, low, high = _project(level, trend, phi, sigma, horizon)
    last = float(prices[-1])
    return {
        "last_price": last,
        "predicted_price": float(mean[-1]),
        "predicted_change": float((mean[-1] / last - 1) * 100),
        "low": float(low[-1]),
        "high": float(high[-1]),
        "path": mean.tolist(),
        "path_low": low.tolist(),
        "path_high": high.tolist(),
        "backtest": _backtest(prices, horizon),
    }
