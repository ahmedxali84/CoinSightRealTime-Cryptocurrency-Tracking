"""
Analysis engine + technical indicators
"""

import numpy as np
import pandas as pd

from .config import logger

NUMERIC_DEFAULTS = {
    "current_price": 0,
    "market_cap": 0,
    "total_volume": 0,
    "price_change_24h": 0.0,
    "volatility_score": 0,
    "market_cap_rank": 999,
    "price_change_1h": 0.0,
    "price_change_7d": 0.0,
    "price_change_30d": 0.0,
    "high_24h": 0.0,
    "low_24h": 0.0,
    "ath": 0.0,
    "ath_change_percentage": 0.0,
}


def to_records(df):
    """DataFrame -> JSON-safe list of dicts (NaN/inf -> None)"""
    if df is None or df.empty:
        return []
    clean = df.replace([np.inf, -np.inf], np.nan).astype(object)
    clean = clean.where(pd.notna(clean), None)
    return clean.to_dict(orient="records")


class AnalysisEngine:
    """Performs data analysis with complete error handling"""

    @staticmethod
    def clean_dataframe(df):
        """Remove NaN, fill missing values"""
        if df.empty:
            return df
        df = df.copy()
        for col, default in NUMERIC_DEFAULTS.items():
            if col in df.columns:
                df[col] = pd.to_numeric(df[col], errors="coerce").fillna(default)
        return df.dropna(subset=["coin_id", "name", "symbol"])

    def _top(self, df, n, by, cols, smallest=False):
        try:
            if df.empty or by not in df.columns:
                return []
            df = self.clean_dataframe(df)
            picked = df.nsmallest(n, by) if smallest else df.nlargest(n, by)
            return to_records(picked[cols])
        except Exception as e:
            logger.error(f"Error ranking by {by}: {e}")
            return []

    def get_top_gainers(self, df, n=5):
        return self._top(df, n, "price_change_24h", ["coin_id", "name", "symbol", "price_change_24h", "current_price"])

    def get_top_losers(self, df, n=5):
        return self._top(df, n, "price_change_24h", ["coin_id", "name", "symbol", "price_change_24h", "current_price"], smallest=True)

    def get_top_by_market_cap(self, df, n=5):
        return self._top(df, n, "market_cap", ["coin_id", "name", "symbol", "market_cap", "current_price"])

    def get_most_volatile(self, df, n=5):
        return self._top(df, n, "volatility_score", ["coin_id", "name", "symbol", "volatility_score", "price_change_24h"])

    def get_volatility_ranking(self, df, n=10):
        return self._top(df, n, "volatility_score", ["coin_id", "name", "symbol", "volatility_score", "price_change_24h", "current_price"])

    def calculate_market_stats(self, df):
        """Calculate market statistics"""
        default_stats = {
            "total_market_cap": 0,
            "avg_market_cap": 0,
            "total_volume": 0,
            "avg_price": 0,
            "median_price": 0,
            "total_coins": 0,
            "avg_volatility": 0,
            "total_gainers": 0,
            "total_losers": 0,
            "market_dominance": {},
        }
        try:
            if df.empty:
                return default_stats
            df = self.clean_dataframe(df)
            stats = {
                "total_market_cap": float(df["market_cap"].sum()),
                "avg_market_cap": float(df["market_cap"].mean()),
                "total_volume": float(df["total_volume"].sum()),
                "avg_price": float(df["current_price"].mean()),
                "median_price": float(df["current_price"].median()),
                "total_coins": int(len(df)),
                "avg_volatility": float(df["volatility_score"].mean()),
                "total_gainers": int((df["price_change_24h"] > 0).sum()),
                "total_losers": int((df["price_change_24h"] < 0).sum()),
                "market_dominance": {},
            }
            total = stats["total_market_cap"]
            if total > 0:
                for _, coin in df.nlargest(5, "market_cap").iterrows():
                    stats["market_dominance"][coin["symbol"]] = float(coin["market_cap"] / total * 100)
            return stats
        except Exception as e:
            logger.error(f"Error calculating stats: {e}")
            return default_stats

    def detect_anomalies(self, df, column="price_change_24h", threshold=3):
        """Detect anomalies using Z-score"""
        try:
            if df.empty or len(df) < 5 or column not in df.columns:
                return []
            df = self.clean_dataframe(df)
            values = df[column].dropna()
            std = values.std()
            if len(values) < 5 or std == 0 or pd.isna(std):
                return []
            df = df.copy()
            df["z_score"] = ((df[column] - values.mean()) / std).fillna(0)
            anomalies = df[df["z_score"].abs() > threshold]
            return to_records(anomalies[["coin_id", "name", "symbol", column, "z_score"]])
        except Exception as e:
            logger.error(f"Error in anomaly detection: {e}")
            return []


class TechnicalIndicators:
    """SMA, EMA, MACD, RSI, Bollinger Bands"""

    @staticmethod
    def calculate_rsi(data, window=14):
        if len(data) < window + 1:
            return pd.Series(50.0, index=data.index)
        delta = data.diff()
        gain = delta.where(delta > 0, 0).rolling(window=window, min_periods=1).mean()
        loss = (-delta.where(delta < 0, 0)).rolling(window=window, min_periods=1).mean()
        rsi = 100 - (100 / (1 + gain / loss.replace(0, np.nan)))
        # No losses in the window: 100 if it only went up, 50 if it was flat
        rsi = rsi.mask(loss == 0, np.where(gain > 0, 100.0, 50.0))
        return rsi.fillna(50)

    @staticmethod
    def add_all_indicators(df):
        if df is None or df.empty:
            return df
        result = df.copy()
        close = result["close"]
        try:
            result["SMA_20"] = close.rolling(window=20, min_periods=1).mean()
            result["SMA_50"] = close.rolling(window=50, min_periods=1).mean()
            result["EMA_12"] = close.ewm(span=12, adjust=False, min_periods=1).mean()
            result["EMA_26"] = close.ewm(span=26, adjust=False, min_periods=1).mean()

            macd = result["EMA_12"] - result["EMA_26"]
            signal = macd.ewm(span=9, adjust=False, min_periods=1).mean()
            result["MACD"] = macd
            result["MACD_signal"] = signal
            result["MACD_histogram"] = macd - signal

            result["RSI"] = TechnicalIndicators.calculate_rsi(close)

            sma = close.rolling(window=20, min_periods=1).mean()
            std = close.rolling(window=20, min_periods=1).std().fillna(0)
            result["BB_middle"] = sma
            result["BB_upper"] = sma + std * 2
            result["BB_lower"] = sma - std * 2

            result = result.fillna(0)
        except Exception as e:
            logger.error(f"Error adding indicators: {e}")
        return result

    @staticmethod
    def detect_trend(df):
        """Detect market trend -> (label, direction)"""
        try:
            if df is None or df.empty or "close" not in df:
                return "NO DATA", "neutral"
            last = df.iloc[-1]
            price = float(last["close"])
            sma_20 = float(last.get("SMA_20", price))
            sma_50 = float(last.get("SMA_50", price))
            rsi = float(last.get("RSI", 50))

            if price > sma_20 and sma_20 > sma_50 and rsi > 50:
                return "STRONG UPTREND", "strong_up"
            if price > sma_20:
                return "UPTREND", "up"
            if price < sma_20 and sma_20 < sma_50 and rsi < 50:
                return "STRONG DOWNTREND", "strong_down"
            if price < sma_20:
                return "DOWNTREND", "down"
            return "NEUTRAL", "neutral"
        except Exception:
            return "NEUTRAL", "neutral"
