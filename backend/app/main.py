"""
FastAPI backend for the Crypto Trading Platform
Run: uvicorn app.main:app --reload --port 8000   (from the backend/ folder)
"""

import asyncio
import contextlib
import io
import json
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime

import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .advisor import evaluate_all
from .agent import NewsAgent
from .analysis import AnalysisEngine, TechnicalIndicators, to_records
from .coingecko import CoinGeckoAPI
from .config import Config
from .database import DatabaseManager
from .etl import ETLPipeline, SchedulerManager
from .binance import BinanceKlines
from .live import MAX_DEVIATION, LiveFeed
from .predictor import forecast

db = DatabaseManager()
api = CoinGeckoAPI()
analysis = AnalysisEngine()
etl = ETLPipeline(api, db)
scheduler = SchedulerManager(etl)
live_feed = LiveFeed()
binance = BinanceKlines()
agent = NewsAgent(db)

ALLOWED_DAYS = {1, 7, 14, 30, 90}
PREDICTION_HORIZONS = {7, 14, 30}
PREDICTION_HISTORY_DAYS = 90
LIVE_PUSH_SECONDS = 1
LIVE_MAPPING_REFRESH_SECONDS = 30
LIVE_STREAM_MAX_SECONDS = 30


@asynccontextmanager
async def lifespan(_app: FastAPI):
    scheduler.start()
    agent.start()
    feed_task = asyncio.create_task(live_feed.run())
    yield
    feed_task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await feed_task
    agent.stop()
    scheduler.stop()


app = FastAPI(title="Crypto Trading Platform API", version="2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=Config.FRONTEND_ORIGINS,
    # Any local dev port (Next.js moves to 3001+ when 3000 is busy)
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["*"],
    allow_headers=["*"],
)


def load_df():
    df = pd.DataFrame(db.get_coins())
    return analysis.clean_dataframe(df) if not df.empty else df


def find_coin(coin_id):
    return next((c for c in db.get_coins() if c["coin_id"] == coin_id), None)


def news_for(coin):
    """News agent's expected move for the next 24h, for insight scores"""
    adj = agent.adjustment(coin["coin_id"], coin["symbol"], coin["current_price"])
    if not adj:
        return None
    return {"move_24h": (NewsAgent.factor(adj, 24) - 1) * 100, "crash_risk": adj["crash_risk"]}


def get_ohlc(coin_id, days):
    """Candle history: Binance for coins it lists (high rate limits), CoinGecko otherwise"""
    coin = find_coin(coin_id)
    if coin:
        symbol = (coin.get("symbol") or "").upper()
        reference = coin.get("current_price") or 0
        # Only ask Binance about symbols its live feed actually trades (or before the feed has loaded)
        if symbol and reference > 0 and (symbol in live_feed.tickers or not live_feed.tickers):
            df = binance.get_ohlc(symbol, days)
            # Same ticker can mean a different coin on Binance - check the price matches
            if df is not None and len(df) and abs(df["close"].iloc[-1] / reference - 1) <= MAX_DEVIATION:
                return df
    return api.get_historical_data(coin_id, days)


def history_unavailable():
    if api.last_error and "429" in api.last_error:
        return HTTPException(status_code=503, detail="CoinGecko rate limit reached - please try again in a minute")
    return HTTPException(status_code=404, detail="Not enough price history for this coin")


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "database": db.backend,
        "etl_interval_seconds": Config.ETL_INTERVAL_SECONDS,
        "last_run": etl.last_run,
        "last_success": etl.last_success,
        "last_error": etl.last_error,
        "live_feed_connected": live_feed.connected,
    }


@app.get("/api/live")
async def live(request: Request):
    """Server-Sent Events: live price per coin, pushed every second"""

    async def stream():
        # Each stream ends after LIVE_STREAM_MAX_SECONDS and the browser reconnects after 1s.
        # Without this, uvicorn's shutdown/--reload waits forever on open streams.
        yield "retry: 1000\n\n"
        mapping, mapped_at = {}, 0.0
        deadline = time.time() + LIVE_STREAM_MAX_SECONDS
        while time.time() < deadline and not await request.is_disconnected():
            if time.time() - mapped_at > LIVE_MAPPING_REFRESH_SECONDS:
                mapping = LiveFeed.build_mapping(await asyncio.to_thread(db.get_coins))
                mapped_at = time.time()
            payload = {"connected": live_feed.connected, "prices": live_feed.snapshot(mapping)}
            yield f"data: {json.dumps(payload)}\n\n"
            await asyncio.sleep(LIVE_PUSH_SECONDS)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/sync")
def sync():
    """Run the ETL pipeline now"""
    if not etl.run():
        raise HTTPException(status_code=502, detail=etl.last_error or "Sync failed")
    return {"ok": True, "last_success": etl.last_success}


@app.get("/api/coins")
def coins():
    df = load_df()
    if df.empty:
        return []
    df = df.sort_values("market_cap", ascending=False).copy()
    # Every 4th hourly point is plenty for a table sparkline
    df["sparkline"] = df["sparkline"].apply(lambda s: s[::4] + s[-1:] if isinstance(s, list) and s else [])
    return to_records(df)


_insights_cache = {"key": None, "data": []}
_insights_lock = threading.Lock()


@app.get("/api/insights")
def insights():
    """Score + signal + 24h forecast for every coin (recomputed once per ETL run or agent command)"""
    raw = db.get_coins()
    latest = max((c.get("extracted_at") or "" for c in raw), default=None)
    key = f"{latest}|{agent.version}" if latest else None
    with _insights_lock:
        if key and _insights_cache["key"] == key:
            return _insights_cache["data"]
        df = load_df()
        data = evaluate_all(df.to_dict(orient="records"), news_for) if not df.empty else []
        _insights_cache.update(key=key, data=data)
        return data


@app.get("/api/predictions/{coin_id}")
def prediction(coin_id: str, horizon: int = Query(7)):
    """Daily price forecast for one coin, with 90 days of history and a backtest"""
    if horizon not in PREDICTION_HORIZONS:
        raise HTTPException(status_code=400, detail=f"horizon must be one of {sorted(PREDICTION_HORIZONS)}")

    # 90 daily candles (Binance 1d klines, or CoinGecko hourly data resampled to days)
    historical = get_ohlc(coin_id, PREDICTION_HISTORY_DAYS)
    if historical is None or len(historical) < 30:
        raise history_unavailable()

    closes = historical["close"].dropna()
    result = forecast(closes.tolist(), horizon)
    if result is None:
        raise history_unavailable()

    ohlc = historical.dropna(subset=["close"])
    history = ohlc.iloc[-90:]

    # Predicted candles: open = previous close, close = model path, wicks = typical daily range of the last 30 days
    recent = ohlc.iloc[-30:]
    half_range = float(((recent["high"] - recent["low"]) / recent["close"]).median() / 2)
    last_ts = closes.index[-1]
    forecast_candles = []
    prev_close = float(closes.iloc[-1])
    for h, (mean, lo, hi) in enumerate(zip(result["path"], result["path_low"], result["path_high"]), start=1):
        top, bottom = max(prev_close, mean), min(prev_close, mean)
        forecast_candles.append({
            "date": (last_ts + pd.Timedelta(days=h)).strftime("%Y-%m-%d"),
            "open": prev_close,
            "close": mean,
            "high": top * (1 + half_range),
            "low": bottom * (1 - half_range),
            "band_low": lo,
            "band_high": hi,
        })
        prev_close = mean

    # News agent command: statistical path x the part of the news shock that hasn't happened yet
    news = None
    coin = find_coin(coin_id)
    adj = agent.adjustment(coin_id, coin["symbol"], result["last_price"]) if coin else None
    if adj:
        path = [p * NewsAgent.factor(adj, h * 24) for h, p in enumerate(result["path"], start=1)]
        news = {
            **adj,
            "path": [{"date": c["date"], "price": p} for c, p in zip(forecast_candles, path)],
            "predicted_price": path[-1],
            "predicted_change": (path[-1] / result["last_price"] - 1) * 100,
        }

    return {
        "coin_id": coin_id,
        "horizon": horizon,
        "history": [
            {"date": ts.strftime("%Y-%m-%d"), "open": float(r.open), "high": float(r.high), "low": float(r.low), "close": float(r.close)}
            for ts, r in history.iterrows()
        ],
        "forecast": forecast_candles,
        "news": news,
        **{k: result[k] for k in ("last_price", "predicted_price", "predicted_change", "low", "high", "backtest")},
    }


@app.get("/api/agent")
def agent_status():
    """News agent: config, latest LLM analysis, active command to the model, headlines, command log"""
    return agent.status()


@app.post("/api/agent/run")
def agent_run():
    """Run the news agent now (fetch news -> LLM -> command)"""
    result = agent.run_cycle("manual")
    if result.get("error"):
        raise HTTPException(status_code=502, detail=result["error"])
    return agent.status()


@app.get("/api/dashboard")
def dashboard():
    """Everything the dashboard needs in one call"""
    df = load_df()
    top_10 = (
        to_records(df.nlargest(10, "market_cap")[["coin_id", "name", "symbol", "current_price", "price_change_24h", "market_cap"]])
        if not df.empty else []
    )
    return {
        "has_data": not df.empty,
        "last_success": etl.last_success,
        "stats": analysis.calculate_market_stats(df),
        "top_coins": top_10,
        "gainers": analysis.get_top_gainers(df, 10),
        "losers": analysis.get_top_losers(df, 10),
        "most_volatile": analysis.get_most_volatile(df, 10),
        "top_market_cap": analysis.get_top_by_market_cap(df, 10),
        "volatility_ranking": analysis.get_volatility_ranking(df, 20),
        "anomalies": analysis.detect_anomalies(df),
    }


@app.get("/api/coins/{coin_id}/chart")
def chart(coin_id: str, days: int = Query(30)):
    """OHLC + volume + technical indicators + trend for one coin"""
    if days not in ALLOWED_DAYS:
        raise HTTPException(status_code=400, detail=f"days must be one of {sorted(ALLOWED_DAYS)}")

    historical = get_ohlc(coin_id, days)
    if historical is None or len(historical) <= 5:
        raise history_unavailable()

    ohlc = TechnicalIndicators.add_all_indicators(historical)
    trend, direction = TechnicalIndicators.detect_trend(ohlc)
    ohlc = ohlc.reset_index()
    ohlc["timestamp"] = ohlc["timestamp"].dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"coin_id": coin_id, "days": days, "trend": trend, "trend_direction": direction, "candles": to_records(ohlc)}


@app.get("/api/export.csv")
def export_csv():
    df = load_df()
    if df.empty:
        raise HTTPException(status_code=404, detail="No data")
    cols = ["name", "symbol", "current_price", "price_change_24h", "market_cap", "total_volume", "volatility_score", "market_cap_rank"]
    out = df.sort_values("market_cap", ascending=False)[cols]
    out.columns = ["Name", "Symbol", "Price", "24h %", "Market Cap", "Volume", "Volatility", "Rank"]
    buf = io.StringIO()
    out.to_csv(buf, index=False)
    filename = f"crypto_data_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
