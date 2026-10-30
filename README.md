# CoinSight — FastAPI + Next.js

Crypto analytics app: an ETL pipeline pulls the top 100 coins (with 7-day hourly sparklines) from CoinGecko every minute, cleans them and stores them in a database.

- **Markets** (`/`) — prices tick every second (Binance public WebSocket → backend → Server-Sent Events), market stats, hot/gainers/losers, live candlestick chart, sortable markets table with sparklines, dominance, volatility and anomaly detection, CSV export. Coins not listed on Binance fall back to CoinGecko's 1-minute data.
- **Predictions** (`/predictions`) — 7/14/30-day forecasts from a damped-trend Holt model on log prices, with an 80% range and a backtest against a naive baseline; 24h forecast for every coin.
- **AI Agent** (`/agent`) — every 10 min reads CoinDesk / Cointelegraph / Decrypt headlines and asks a Groq-hosted LLM for crash risk, expected market move and horizon. A meaningful call becomes a command to the prediction model (news-adjusted forecasts and scores). Every minute the agent compares the real market move with the command; once ~80% of it has happened (or the horizon ends) the model recalibrates on the real data and the agent issues its next command. Needs `GROQ_API_KEY` in `backend/.env`.
- **Insights** (`/insights`) — rule-based 0–100 score and Strong Buy … Strong Sell signal per coin (trend, momentum, RSI, backtested forecast, liquidity, size, volatility), with the reasons behind each score. Not financial advice.

```
backend/    FastAPI: ETL, scheduler, analysis, REST API
frontend/   Next.js (App Router, TypeScript) dashboard
```

## Run it

**1. Backend** (Python 3.10+)

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env          # optional; defaults work as-is
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

**2. Frontend** (Node 18.18+)

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

Dashboard: http://localhost:3000

## Database

- **PostgreSQL** — used when `DATABASE_URL` is set in `backend/.env`
- **SQLite** — otherwise, a local file `backend/crypto.db` (nothing to set up)

### PostgreSQL (local)

1. Create an empty database, e.g. `coinsight_db` in pgAdmin (or `CREATE DATABASE coinsight_db;`).
2. Add the connection URL to `backend/.env`:
   ```
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/coinsight_db
   ```
   If the password contains special characters, URL-encode them: `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`, `%` → `%25`, `?` → `%3F`, `&` → `%26`, space → `%20`.
3. Start the backend. The `crypto_market` table and its indexes are created automatically, and the ETL upserts the top 100 coins every minute (one transaction per run). `GET /api/health` shows `"database": "postgres"`.

All PostgreSQL queries are in `backend/sql/`: `schema.sql` (table + indexes), `upsert_coins.sql` (ETL insert/update) and `get_coins.sql` (read for the API). `schema.sql` can also be run by hand in the pgAdmin Query Tool.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Status, database type, last ETL run / error |
| POST | `/api/sync` | Run the ETL pipeline now |
| GET | `/api/coins` | Latest data for all coins |
| GET | `/api/dashboard` | Stats, dominance, top coins, gainers/losers, volatility, anomalies |
| GET | `/api/coins/{coin_id}/chart?days=30` | OHLC + volume + indicators + trend (`days`: 1, 7, 14, 30, 90) |
| GET | `/api/predictions/{coin_id}?horizon=7` | Daily forecast + 80% range + backtest (`horizon`: 7, 14, 30) |
| GET | `/api/live` | Server-Sent Events stream: live price, 24h change/high/low per coin, every second |
| GET | `/api/agent` | News agent status, latest LLM analysis, active command, headlines, command log |
| POST | `/api/agent/run` | Run the news agent now |
| GET | `/api/insights` | Score, signal, risk, RSI, 24h forecast and reasons for every coin |
| GET | `/api/export.csv` | Market data as CSV |
