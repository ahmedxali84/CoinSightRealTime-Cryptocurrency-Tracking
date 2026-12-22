# CoinSight — FastAPI + Next.js

Crypto analytics app: an ETL pipeline pulls the top 100 coins (with 7-day hourly sparklines) from CoinGecko every minute, cleans them and stores them in a database.

- **Markets** (`/`) — prices tick every second (Binance public WebSocket → backend → Server-Sent Events), market stats, hot/gainers/losers, live candlestick chart, sortable markets table with sparklines, dominance, volatility and anomaly detection, CSV export. Coins not listed on Binance fall back to CoinGecko's 1-minute data.
- **Predictions** (`/predictions`) — 7/14/30-day forecasts from a damped-trend Holt model on log prices, with an 80% range and a backtest against a naive baseline; 24h forecast for every coin.
- **AI Agent** (`/agent`) — every 10 min reads CoinDesk / Cointelegraph / Decrypt headlines and asks a Groq-hosted LLM for crash risk, expected market move and horizon. A meaningful call becomes a command to the prediction model (news-adjusted forecasts and scores). Every minute the agent compares the real market move with the command; once ~80% of it has happened (or the horizon ends) the model recalibrates on the real data and the agent issues its next command. Needs `GROQ_API_KEY` in `backend/.env`.
- **Portfolio** (`/portfolio`) and **Alerts** (`/alerts`) — for logged-in users: record purchases and see live profit/loss; set price alerts that are checked after every sync and pop up a notification when they fire.
- **Accounts** — guests get a 5-minute free preview, then a sign-up / log-in popup. Closing it (✕) gives one more minute before it returns (TradingView-style). Preview time only counts while the tab is visible and survives page refreshes. Logged-in users can star coins into a watchlist (☆ in the markets table, ★ Watchlist filter). Users, sessions and watchlists are stored in the database (`users`, `user_sessions`, `user_watchlist`); passwords are hashed with PBKDF2-SHA256 and only a SHA-256 of each session token is kept.
- **Insights** (`/insights`) — rule-based 0–100 score and Strong Buy … Strong Sell signal per coin (trend, momentum, RSI, backtested forecast, liquidity, size, volatility), with the reasons behind each score. Not financial advice.

```
backend/    FastAPI: ETL, scheduler, analysis, REST API
frontend/   Next.js (App Router, TypeScript) dashboard
```

**Design** — midnight black `#0B0B0C`, white `#FFFFFF` and lime `#C6F432` on a 60-30-10 split (black page and data surfaces / charcoal cards and white text / lime accents). The Markets hero is a real-time 3D scene (Three.js via React Three Fiber): a procedurally modelled coin with a reeded edge and embossed face, the top coins on a tilted orbit, and pointer parallax. GSAP drives the intro, count-up stats, scroll reveals, 3D card tilt, the sliding nav indicator and page transitions. Motion turns off with the OS "reduce motion" setting, and the 3D scene pauses when off screen.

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

### Tables (10)

```
crypto_market ──< coin_price_history >── etl_runs        price of every coin at every ETL run
users ──< user_sessions                                   logged-in browsers
users ──< user_watchlist     >── crypto_market            starred coins
users ──< portfolio_holdings >── crypto_market            purchases (quantity, buy price)
users ──< price_alerts       >── crypto_market            "BTC above $100k", checked after every ETL run
news_articles, agent_analyses                             every headline the AI agent read and every analysis it made
```

| Table | Filled by |
| --- | --- |
| `crypto_market` | ETL, every minute (latest row per coin) |
| `etl_runs`, `coin_price_history` | ETL, every run; rows older than `HISTORY_KEEP_DAYS` (default 30) are deleted |
| `news_articles`, `agent_analyses` | AI agent, every analysis (needs `GROQ_API_KEY`) |
| `users`, `user_sessions` | Sign up / log in |
| `user_watchlist`, `portfolio_holdings`, `price_alerts` | Logged-in users (Markets ☆, Portfolio, Alerts pages) |

Deleting a user deletes their sessions, watchlist, holdings and alerts.

All PostgreSQL queries are in `backend/sql/`: `schema.sql` (table + indexes), `market/` (ETL runs + price history), `agent/` (news + analyses), `users/` (accounts, watchlist, portfolio, alerts; `all_users.sql` lists every user for pgAdmin). Each folder has `schema.sql`, a `schema.sqlite.sql` for the SQLite fallback, and one file per query; `upsert_coins.sql` (ETL insert/update) and `get_coins.sql` (read for the API). `schema.sql` can also be run by hand in the pgAdmin Query Tool.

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
| POST | `/api/auth/signup` | Create an account (`name`, `email`, `password` ≥ 8 chars) → `token` + `user` |
| POST | `/api/auth/login` | Log in (`email`, `password`) → `token` + `user` |
| GET | `/api/auth/me` | Current user for `Authorization: Bearer <token>` (401 if not logged in) |
| POST | `/api/auth/logout` | End the session for the bearer token |
| GET | `/api/watchlist` | Logged-in user's starred coins with market data (bearer token) |
| POST / DELETE | `/api/watchlist/{coin_id}` | Star / unstar a coin; returns the updated watchlist |
| GET / POST | `/api/portfolio` | Holdings with value and profit/loss / add a purchase (`coin_id`, `quantity`, `buy_price`, `note`) |
| DELETE | `/api/portfolio/{id}` | Delete a purchase |
| GET / POST | `/api/alerts` | Price alerts / create one (`coin_id`, `direction`: above or below, `target_price`) |
| DELETE | `/api/alerts/{id}` | Delete an alert |
| GET | `/api/coins/{coin_id}/history?hours=24` | Price snapshots stored by this app |
| GET | `/api/etl/runs?limit=20` | ETL run log |
| GET | `/api/agent/news?limit=50` | Headlines the agent read |
| GET | `/api/agent/analyses?limit=20` | Past agent analyses and actions |
