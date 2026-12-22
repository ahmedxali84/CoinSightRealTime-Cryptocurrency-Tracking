"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Chart, { CHART_COLORS, SCALE_ACCENT, SCALE_DOWN_UP } from "@/components/Plot";
import CoinCell from "@/components/CoinCell";
import Sparkline from "@/components/Sparkline";
import CandleChart from "@/components/CandleChart";
import MarketHero from "@/components/MarketHero";
import { api, type ChartData, type Coin } from "@/lib/api";
import { fmtCompact, fmtPct, fmtPrice, fmtTime, tone } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { useLivePrices } from "@/lib/useLivePrices";
import { useAuth } from "@/lib/auth";

const LIVE_MS = 15_000; // CoinGecko snapshot; prices themselves tick every second via useLivePrices
const CANDLE_REFRESH_MS = 5 * 60_000;
const TIMEFRAMES = [1, 7, 14, 30, 90];

type SortKey = "market_cap_rank" | "current_price" | "price_change_1h" | "price_change_24h" | "price_change_7d" | "market_cap" | "total_volume";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "current_price", label: "Price" },
  { key: "price_change_1h", label: "1h" },
  { key: "price_change_24h", label: "24h" },
  { key: "price_change_7d", label: "7d" },
  { key: "market_cap", label: "Market Cap" },
  { key: "total_volume", label: "Volume (24h)" },
];

const looksStable = (c: Coin) => Math.abs(c.current_price - 1) < 0.01 && Math.abs(c.price_change_24h) < 0.5;

export default function MarketsPage() {
  const [live, setLive] = useState(true);
  const coinsQ = usePolling(api.coins, LIVE_MS, live);
  const dashQ = usePolling(api.dashboard, LIVE_MS, live);
  const liveFeed = useLivePrices(live);

  // CoinGecko snapshot (market cap, 7d, sparkline…) with per-second prices on top
  const coins = useMemo(() => {
    if (!coinsQ.data) return null;
    return coinsQ.data.map((c) => {
      const t = liveFeed.prices[c.coin_id];
      return t
        ? { ...c, current_price: t.price, price_change_24h: t.change_24h, high_24h: t.high_24h, low_24h: t.low_24h }
        : c;
    });
  }, [coinsQ.data, liveFeed.prices]);
  const dash = dashQ.data;

  const [selectedId, setSelectedId] = useState("");
  const [days, setDays] = useState(7);
  const [chart, setChart] = useState<ChartData | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const marketsRef = useRef<HTMLDivElement>(null);

  const [search, setSearch] = useState("");
  const [onlyWatched, setOnlyWatched] = useState(false);
  const { user, watchlist, isWatched, toggleWatch, openAuth } = useAuth();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "market_cap_rank", desc: false });

  // Flash rows whose price changed since the previous tick
  const prevPrices = useRef(new Map<string, number>());
  const [flash, setFlash] = useState<Record<string, "up" | "down">>({});
  useEffect(() => {
    if (!coins) return;
    const changed: Record<string, "up" | "down"> = {};
    for (const c of coins) {
      const prev = prevPrices.current.get(c.coin_id);
      if (prev !== undefined && prev !== c.current_price) changed[c.coin_id] = c.current_price > prev ? "up" : "down";
      prevPrices.current.set(c.coin_id, c.current_price);
    }
    if (Object.keys(changed).length === 0) return;
    setFlash(changed);
    // Cleared before the next 1s tick so the animation can replay
    const id = setTimeout(() => setFlash({}), 700);
    return () => clearTimeout(id);
  }, [coins]);

  useEffect(() => {
    if (!selectedId && coins?.length) setSelectedId(coins[0].coin_id);
  }, [coins, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setChartLoading(true);
    setChartError(null);
    api.chart(selectedId, days)
      .then((c) => !cancelled && setChart(c))
      .catch((e) => {
        if (cancelled) return;
        setChart(null);
        setChartError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => !cancelled && setChartLoading(false));
    // Candle history rolls forward in the background; the live price moves the last candle in between
    const id = setInterval(() => {
      api.chart(selectedId, days).then((c) => !cancelled && setChart(c)).catch(() => {});
    }, CANDLE_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [selectedId, days]);

  const selected = coins?.find((c) => c.coin_id === selectedId);

  const overview = useMemo(() => {
    if (!coins) return null;
    const byChange = [...coins].sort((a, b) => b.price_change_24h - a.price_change_24h);
    return {
      hot: [...coins].filter((c) => !looksStable(c)).sort((a, b) => b.total_volume - a.total_volume).slice(0, 5),
      gainers: byChange.slice(0, 5),
      losers: byChange.slice(-5).reverse(),
    };
  }, [coins]);

  const rows = useMemo(() => {
    if (!coins) return [];
    const q = search.trim().toLowerCase();
    const watched = onlyWatched && user;
    const filtered = coins.filter(
      (c) =>
        (!q || c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)) &&
        (!watched || isWatched(c.coin_id)),
    );
    const dir = sort.desc ? -1 : 1;
    return [...filtered].sort((a, b) => (a[sort.key] - b[sort.key]) * dir);
  }, [coins, search, sort, onlyWatched, user, isWatched]);

  function selectCoin(id: string) {
    setSelectedId(id);
    chartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "market_cap_rank" }));
  }

  // Coins that orbit the 3D Bitcoin in the hero: largest non-stablecoins after BTC
  const heroCoins = useMemo(
    () =>
      (coins ?? [])
        .filter((c) => c.coin_id !== "bitcoin" && !looksStable(c))
        .sort((a, b) => a.market_cap_rank - b.market_cap_rank)
        .slice(0, 7)
        .map((c) => ({ symbol: c.symbol.toUpperCase(), change: c.price_change_24h ?? 0, price: c.current_price })),
    [coins],
  );

  const error = coinsQ.error ?? dashQ.error;
  const stats = dash?.stats;
  const btcDominance = stats?.market_dominance.BTC;

  return (
    <>
      <MarketHero
        totalMarketCap={stats?.total_market_cap}
        volume24h={stats?.total_volume}
        btcDominance={btcDominance}
        gainers={stats?.total_gainers}
        losers={stats?.total_losers}
        coins={heroCoins}
        onExplore={() => marketsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        liveControl={
          <button
            className={`live ${live && liveFeed.connected ? "on" : ""}`}
            onClick={() => setLive((v) => !v)}
            title={live ? "Pause live updates" : "Resume live updates"}
          >
            <span className="live-dot" />
            {!live ? "Paused" : liveFeed.connected ? "Live · every second" : "Live feed offline · 1-min data"}
            {" · "}{fmtTime(liveFeed.updatedAt ?? coinsQ.updatedAt)}
          </button>
        }
      />

      {error && (
        <div className="callout callout-error">
          Backend not reachable ({error}). Start it with <code>python -m uvicorn app.main:app --reload --port 8000</code> in the <code>backend</code> folder.
        </div>
      )}
      {!error && !coins && <div className="callout">Loading market data…</div>}
      {coins && coins.length === 0 && (
        <div className="callout callout-warn">No data yet. The first sync runs on backend start — or press <b>Sync now</b>.</div>
      )}

      {stats && coins && coins.length > 0 && (
        <div className="grid grid-4">
          <div className="panel">
            <div className="stat-label">Total Market Cap</div>
            <div className="stat-value num">{fmtCompact(stats.total_market_cap)}</div>
            <div className="stat-sub">Top {stats.total_coins} coins</div>
          </div>
          <div className="panel">
            <div className="stat-label">24h Volume</div>
            <div className="stat-value num">{fmtCompact(stats.total_volume)}</div>
            <div className="stat-sub">Avg volatility score {Math.round(stats.avg_volatility).toLocaleString()}</div>
          </div>
          <div className="panel">
            <div className="stat-label">BTC Dominance</div>
            <div className="stat-value num">{btcDominance != null ? `${btcDominance.toFixed(1)}%` : "—"}</div>
            <div className="stat-sub">Share of top-100 market cap</div>
          </div>
          <div className="panel">
            <div className="stat-label">Market Breadth (24h)</div>
            <div className="stat-value num">
              <span className="up">{stats.total_gainers}</span> <span className="muted">/</span> <span className="down">{stats.total_losers}</span>
            </div>
            <div className="breadth">
              <span style={{ flex: stats.total_gainers }} />
              <span style={{ flex: stats.total_losers }} />
            </div>
          </div>
        </div>
      )}

      {overview && coins && coins.length > 0 && (
        <div className="grid grid-3 section">
          <MiniList title="🔥 Hot (by volume)" coins={overview.hot} onSelect={selectCoin} value={(c) => fmtCompact(c.total_volume)} />
          <MiniList title="🚀 Top Gainers" coins={overview.gainers} onSelect={selectCoin} />
          <MiniList title="📉 Top Losers" coins={overview.losers} onSelect={selectCoin} />
        </div>
      )}

      {selected && (
        <div className="panel panel-tight section" ref={chartRef}>
          <div className="coin-head">
            <CoinCell image={selected.image} name={selected.name} symbol={selected.symbol} size={32} />
            <span className={`big-price num ${flash[selected.coin_id] ? tone(flash[selected.coin_id] === "up" ? 1 : -1) : ""}`}>
              {fmtPrice(selected.current_price)}
            </span>
            <div className="kv"><span>24h Change</span><span className={`num ${tone(selected.price_change_24h)}`}>{fmtPct(selected.price_change_24h)}</span></div>
            <div className="kv"><span>24h High</span><span className="num">{fmtPrice(selected.high_24h)}</span></div>
            <div className="kv"><span>24h Low</span><span className="num">{fmtPrice(selected.low_24h)}</span></div>
            <div className="kv"><span>Market Cap</span><span className="num">{fmtCompact(selected.market_cap)}</span></div>
            <div className="kv"><span>Volume</span><span className="num">{fmtCompact(selected.total_volume)}</span></div>
            <div className="spacer" />
            <div className="toolbar">
              <select className="select" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} aria-label="Select coin">
                {coins?.map((c) => (
                  <option key={c.coin_id} value={c.coin_id}>{c.symbol} — {c.name}</option>
                ))}
              </select>
              <div className="segmented" role="radiogroup" aria-label="Timeframe">
                {TIMEFRAMES.map((d) => (
                  <button key={d} role="radio" aria-checked={days === d} className={days === d ? "active" : ""} onClick={() => setDays(d)}>
                    {d === 1 ? "1D" : `${d}D`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="chart-body">
            {chartLoading && <div className="chart-loading">Loading chart…</div>}
            {!chartLoading && chartError && <div className="chart-loading">{chartError}</div>}
            {!chartLoading && chart && (
              <>
                <div className="toolbar" style={{ padding: "8px 8px 0" }}>
                  <span className="muted">Trend:</span>
                  <span className={`badge ${chart.trend_direction.includes("up") ? "badge-buy" : chart.trend_direction.includes("down") ? "badge-sell" : "badge-na"}`}>
                    {chart.trend}
                  </span>
                </div>
                <CandleChart candles={chart.candles} live={live ? liveFeed.prices[selectedId] : undefined} revision={`${selectedId}-${days}`} />
              </>
            )}
          </div>
        </div>
      )}

      {coins && coins.length > 0 && (
        <div className="section" ref={marketsRef} style={{ scrollMarginTop: 80 }}>
          <div className="section-title">
            <span>All Markets</span>
            <div className="toolbar">
              <div className="segmented" role="radiogroup" aria-label="Show">
                <button role="radio" aria-checked={!onlyWatched} className={!onlyWatched ? "active" : ""} onClick={() => setOnlyWatched(false)}>
                  All
                </button>
                <button
                  role="radio"
                  aria-checked={onlyWatched}
                  className={onlyWatched ? "active" : ""}
                  onClick={() => (user ? setOnlyWatched(true) : openAuth("signup"))}
                  title={user ? "Coins you starred" : "Log in to build a watchlist"}
                >
                  ★ Watchlist{user ? ` (${watchlist.length})` : ""}
                </button>
              </div>
              <input className="input" placeholder="Search coin…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search coins" />
              <a className="btn btn-sm" href={api.exportUrl} download>Export CSV</a>
            </div>
          </div>
          <div className="panel panel-tight">
            <div className="table-wrap table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th className="left star-col" aria-label="Watchlist" />
                    <th className={`left sortable ${sort.key === "market_cap_rank" ? "sorted" : ""}`} onClick={() => toggleSort("market_cap_rank")}>#</th>
                    <th className="left">Name</th>
                    {COLUMNS.map((col) => (
                      <th key={col.key} className={`sortable ${sort.key === col.key ? "sorted" : ""}`} onClick={() => toggleSort(col.key)}>
                        {col.label}{sort.key === col.key ? (sort.desc ? " ↓" : " ↑") : ""}
                      </th>
                    ))}
                    <th>Last 7 Days</th>
                  </tr>
                </thead>
                <tbody>
                  {onlyWatched && user && rows.length === 0 && (
                    <tr>
                      <td colSpan={COLUMNS.length + 4} className="left muted" style={{ padding: 24, textAlign: "center" }}>
                        {watchlist.length ? "No starred coin matches your search." : "Your watchlist is empty. Tap ☆ next to any coin to add it."}
                      </td>
                    </tr>
                  )}
                  {rows.map((c) => (
                    <tr
                      key={c.coin_id}
                      className={`clickable ${c.coin_id === selectedId ? "selected" : ""} ${flash[c.coin_id] ? `flash-${flash[c.coin_id]}` : ""}`}
                      onClick={() => selectCoin(c.coin_id)}
                    >
                      <td className="left star-col">
                        <button
                          className={`star ${isWatched(c.coin_id) ? "on" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWatch(c.coin_id).catch(() => undefined);
                          }}
                          aria-pressed={isWatched(c.coin_id)}
                          aria-label={isWatched(c.coin_id) ? `Remove ${c.name} from watchlist` : `Add ${c.name} to watchlist`}
                          title={user ? (isWatched(c.coin_id) ? "Remove from watchlist" : "Add to watchlist") : "Log in to build a watchlist"}
                        >
                          {isWatched(c.coin_id) ? "★" : "☆"}
                        </button>
                      </td>
                      <td className="left muted num">{c.market_cap_rank}</td>
                      <td className="left"><CoinCell image={c.image} name={c.name} symbol={c.symbol} /></td>
                      <td className="num">{fmtPrice(c.current_price)}</td>
                      <td className={`num ${tone(c.price_change_1h)}`}>{fmtPct(c.price_change_1h)}</td>
                      <td className={`num ${tone(c.price_change_24h)}`}>{fmtPct(c.price_change_24h)}</td>
                      <td className={`num ${tone(c.price_change_7d)}`}>{fmtPct(c.price_change_7d)}</td>
                      <td className="num">{fmtCompact(c.market_cap)}</td>
                      <td className="num">{fmtCompact(c.total_volume)}</td>
                      <td><Sparkline points={c.sparkline} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {dash?.has_data && (
        <div className="section">
          <div className="section-title">Market Analytics</div>
          <div className="grid grid-2">
            <div className="panel">
              <h3>Market Dominance (Top 5)</h3>
              {Object.entries(dash.stats.market_dominance).map(([symbol, pct]) => (
                <div key={symbol} className="dom-row">
                  <b>{symbol}</b>
                  <div className="dom-track"><span style={{ width: `${pct}%` }} /></div>
                  <span className="num" style={{ textAlign: "right" }}>{pct.toFixed(1)}%</span>
                </div>
              ))}
            </div>

            <div className="panel">
              <h3>🚨 Anomaly Detection (|z-score| &gt; 3)</h3>
              {dash.anomalies.length === 0 ? (
                <p className="muted">No unusual 24h moves right now.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th className="left">Coin</th><th>24h</th><th>Z-score</th></tr>
                    </thead>
                    <tbody>
                      {dash.anomalies.map((a) => (
                        <tr key={a.coin_id} className="clickable" onClick={() => selectCoin(a.coin_id)}>
                          <td className="left"><b>{a.symbol}</b> <span className="muted">{a.name}</span></td>
                          <td className={`num ${tone(a.price_change_24h)}`}>{fmtPct(a.price_change_24h)}</td>
                          <td className="num">{a.z_score.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="panel">
              <h3>⚡ Most Volatile</h3>
              <Chart
                data={[{
                  type: "bar",
                  x: dash.most_volatile.map((c) => c.symbol),
                  y: dash.most_volatile.map((c) => c.volatility_score),
                  text: dash.most_volatile.map((c) => c.name),
                  hovertemplate: "<b>%{text}</b><br>Volatility score: %{y:,.0f}<extra></extra>",
                  marker: { color: dash.most_volatile.map((c) => c.volatility_score), colorscale: SCALE_ACCENT },
                }]}
                layout={{ margin: { l: 70, r: 10, t: 10, b: 40 } }}
              />
            </div>

            <div className="panel">
              <h3>📊 Volatility vs Price Change</h3>
              <Chart
                data={[{
                  type: "scatter",
                  mode: "markers",
                  x: dash.volatility_ranking.map((c) => c.volatility_score),
                  y: dash.volatility_ranking.map((c) => c.price_change_24h),
                  text: dash.volatility_ranking.map((c) => c.name),
                  hovertemplate: "<b>%{text}</b><br>Volatility: %{x:,.0f}<br>24h: %{y:.2f}%<extra></extra>",
                  marker: {
                    size: 12,
                    color: dash.volatility_ranking.map((c) => c.price_change_24h),
                    colorscale: SCALE_DOWN_UP,
                    cmid: 0,
                    line: { color: CHART_COLORS.grid, width: 1 },
                  },
                }]}
                layout={{
                  margin: { l: 55, r: 10, t: 10, b: 50 },
                  xaxis: { title: { text: "Volatility score" }, type: "log" },
                  yaxis: { title: { text: "24h change (%)" } },
                }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function MiniList({ title, coins, onSelect, value }: {
  title: string;
  coins: Coin[];
  onSelect: (id: string) => void;
  value?: (c: Coin) => string;
}) {
  return (
    <div className="panel">
      <h3>{title}</h3>
      <div className="mini-list">
        {coins.map((c) => (
          <button key={c.coin_id} className="mini-row" onClick={() => onSelect(c.coin_id)}>
            <CoinCell image={c.image} name={c.name} symbol={c.symbol} size={20} />
            <span className="num">{value ? value(c) : fmtPrice(c.current_price)}</span>
            <span className={`num ${tone(c.price_change_24h)}`}>{fmtPct(c.price_change_24h)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
