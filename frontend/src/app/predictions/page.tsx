"use client";

import { useEffect, useMemo, useState } from "react";
import Chart, { CHART_COLORS } from "@/components/Plot";
import CoinCell from "@/components/CoinCell";
import { api, type Backtest, type Prediction } from "@/lib/api";
import { fmtPct, fmtPrice, tone } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { useLivePrices, withLive, type LiveTicker } from "@/lib/useLivePrices";

const HORIZONS = [7, 14, 30];

export default function PredictionsPage() {
  const insightsQ = usePolling(api.insights, 60_000);
  const live = useLivePrices();
  const insights = useMemo(
    () => (insightsQ.data ? withLive(insightsQ.data, live.prices) : null),
    [insightsQ.data, live.prices],
  );

  const [selectedId, setSelectedId] = useState("");
  const [horizon, setHorizon] = useState(7);
  const [pred, setPred] = useState<Prediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showStable, setShowStable] = useState(false);

  // Coin picker in market-cap order
  const coinOptions = useMemo(
    () => (insights ? [...insights].sort((a, b) => a.market_cap_rank - b.market_cap_rank) : []),
    [insights],
  );

  useEffect(() => {
    if (!selectedId && coinOptions.length) setSelectedId(coinOptions[0].coin_id);
  }, [coinOptions, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.prediction(selectedId, horizon)
      .then((p) => !cancelled && setPred(p))
      .catch((e) => {
        if (cancelled) return;
        setPred(null);
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId, horizon]);

  const selected = coinOptions.find((c) => c.coin_id === selectedId);

  const outlook = useMemo(() => {
    if (!insights) return [];
    return insights
      .filter((i) => i.forecast_24h && (showStable || i.category !== "Stablecoin"))
      .sort((a, b) => b.forecast_24h!.predicted_change - a.forecast_24h!.predicted_change);
  }, [insights, showStable]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Price Predictions</h1>
          <p>
            Forecasts from a damped-trend exponential smoothing model (Holt) fitted on log prices.
            Every forecast is backtested on the most recent data and compared with a naive
            &ldquo;price stays the same&rdquo; guess, so you can see whether the model adds any value.
          </p>
        </div>
      </div>

      <div className="callout callout-warn">
        ⚠️ Crypto prices are extremely hard to predict. Treat these numbers as a statistical estimate with a wide range, not a promise.
      </div>

      {insightsQ.error && <div className="callout callout-error section">Backend not reachable ({insightsQ.error}).</div>}

      <div className="panel panel-tight section">
        <div className="coin-head">
          {selected && <CoinCell image={selected.image} name={selected.name} symbol={selected.symbol} size={32} />}
          <div className="spacer" />
          <div className="toolbar">
            <select className="select" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} aria-label="Select coin">
              {coinOptions.map((c) => (
                <option key={c.coin_id} value={c.coin_id}>{c.symbol} — {c.name}</option>
              ))}
            </select>
            <div className="segmented" role="radiogroup" aria-label="Forecast horizon">
              {HORIZONS.map((h) => (
                <button key={h} role="radio" aria-checked={horizon === h} className={horizon === h ? "active" : ""} onClick={() => setHorizon(h)}>
                  {h} days
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && <div className="chart-loading">Running forecast…</div>}
        {!loading && error && <div className="chart-loading">{error}</div>}
        {!loading && pred && (
          <>
            <div className="grid grid-4" style={{ padding: 20 }}>
              <div>
                <div className="stat-label">Current price</div>
                <div className="stat-value num">{fmtPrice(pred.last_price)}</div>
              </div>
              <div>
                <div className="stat-label">Predicted in {pred.horizon} days</div>
                <div className="stat-value num">{fmtPrice(pred.predicted_price)}</div>
                <div className={`stat-sub num ${tone(pred.predicted_change)}`}>{fmtPct(pred.predicted_change)}</div>
              </div>
              <div>
                <div className="stat-label">80% likely range</div>
                <div className="stat-value num" style={{ fontSize: 18 }}>{fmtPrice(pred.low)} – {fmtPrice(pred.high)}</div>
                <div className="stat-sub">
                  {fmtPct((pred.low / pred.last_price - 1) * 100)} to {fmtPct((pred.high / pred.last_price - 1) * 100)}
                </div>
              </div>
              <div>
                <div className="stat-label">Backtest (last {pred.horizon} days)</div>
                <BacktestSummary backtest={pred.backtest} />
              </div>
            </div>
            {pred.news && (
              <div className="callout callout-warn" style={{ margin: "0 20px" }}>
                🤖 <b>AI news agent command active</b> (crash risk {pred.news.crash_risk}%): {pred.news.summary}
                <div style={{ marginTop: 6 }}>
                  News-adjusted price in {pred.horizon} days:{" "}
                  <b className="num">{fmtPrice(pred.news.predicted_price)}</b>{" "}
                  <span className={`num ${tone(pred.news.predicted_change)}`}>({fmtPct(pred.news.predicted_change)})</span>
                  <span className="muted"> · {fmtPct(pred.news.remaining_pct)} of the expected move still to come, over ~{Math.round(pred.news.hours_left)}h</span>
                </div>
              </div>
            )}
            <div className="chart-body">
              <ForecastChart pred={pred} live={live.prices[pred.coin_id]} />
            </div>
          </>
        )}
      </div>

      <div className="section">
        <div className="section-title">
          <span>Next 24 Hours — All Coins</span>
          <label className="toolbar muted" style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={showStable} onChange={(e) => setShowStable(e.target.checked)} />
            Show stablecoins
          </label>
        </div>
        <p className="muted" style={{ marginBottom: 12 }}>
          Hourly model on the last 7 days. &ldquo;Beats naive&rdquo; means the model&rsquo;s error over the last 24h was lower than just assuming no change.
        </p>
        <div className="panel panel-tight">
          <div className="table-wrap table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th className="left">Coin</th>
                  <th>Price</th>
                  <th>Predicted (24h)</th>
                  <th>Change</th>
                  <th>80% range</th>
                  <th>Model error</th>
                  <th>Naive error</th>
                  <th>Beats naive</th>
                </tr>
              </thead>
              <tbody>
                {outlook.map((i) => {
                  const f = i.forecast_24h!;
                  const bt = f.backtest;
                  return (
                    <tr
                      key={i.coin_id}
                      className={`clickable ${i.coin_id === selectedId ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedId(i.coin_id);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      <td className="left"><CoinCell image={i.image} name={i.name} symbol={i.symbol} /></td>
                      <td className="num">{fmtPrice(i.current_price)}</td>
                      <td className="num">{fmtPrice(f.predicted_price)}</td>
                      <td><span className={`pct-chip num ${tone(f.predicted_change)}`}>{fmtPct(f.predicted_change)}</span></td>
                      <td className="num muted">{fmtPrice(f.low)} – {fmtPrice(f.high)}</td>
                      <td className="num">{bt ? `${bt.mape.toFixed(2)}%` : "—"}</td>
                      <td className="num muted">{bt ? `${bt.naive_mape.toFixed(2)}%` : "—"}</td>
                      <td>{bt ? (bt.mape <= bt.naive_mape ? <span className="badge badge-buy">Yes</span> : <span className="badge badge-na">No</span>) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

function BacktestSummary({ backtest }: { backtest: Backtest }) {
  if (!backtest) return <div className="stat-sub">Not enough history</div>;
  const beats = backtest.mape <= backtest.naive_mape;
  return (
    <>
      <div className="stat-value num" style={{ fontSize: 18 }}>
        {backtest.mape.toFixed(2)}% <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>avg error</span>
      </div>
      <div className="stat-sub">
        Naive: {backtest.naive_mape.toFixed(2)}% ·{" "}
        <span className={beats ? "up" : "down"}>{beats ? "model better" : "naive better"}</span> ·{" "}
        direction {backtest.direction_correct ? <span className="up">✓</span> : <span className="down">✗</span>}
      </div>
    </>
  );
}

function ForecastChart({ pred, live }: { pred: Prediction; live?: LiveTicker }) {
  // Today's candle follows the live price, like on the Markets chart
  const history = useMemo(() => {
    if (!live || pred.history.length === 0) return pred.history;
    const last = pred.history[pred.history.length - 1];
    return [
      ...pred.history.slice(0, -1),
      { ...last, close: live.price, high: Math.max(last.high, live.price), low: Math.min(last.low, live.price) },
    ];
  }, [pred.history, live]);

  const last = history[history.length - 1];
  const f = pred.forecast;
  // Band starts at the last real close so it connects to the history
  const bandX = [last.date, ...f.map((c) => c.date)];

  return (
    <Chart
      height={480}
      data={[
        {
          type: "scatter", mode: "lines", name: "80% range (low)", showlegend: false, hoverinfo: "skip",
          x: bandX, y: [last.close, ...f.map((c) => c.band_low)],
          line: { width: 0 },
        },
        {
          type: "scatter", mode: "lines", name: "80% likely range", hoverinfo: "skip",
          x: bandX, y: [last.close, ...f.map((c) => c.band_high)],
          fill: "tonexty", fillcolor: "rgba(255, 255, 255, 0.08)", line: { width: 0 },
        },
        {
          type: "candlestick", name: "Actual",
          x: history.map((c) => c.date),
          open: history.map((c) => c.open), high: history.map((c) => c.high),
          low: history.map((c) => c.low), close: history.map((c) => c.close),
          increasing: { line: { color: CHART_COLORS.up }, fillcolor: CHART_COLORS.up },
          decreasing: { line: { color: CHART_COLORS.down }, fillcolor: CHART_COLORS.down },
        },
        {
          // Hollow, faded candles so predictions never look like real data
          type: "candlestick", name: "Predicted",
          x: f.map((c) => c.date),
          open: f.map((c) => c.open), high: f.map((c) => c.high),
          low: f.map((c) => c.low), close: f.map((c) => c.close),
          increasing: { line: { color: CHART_COLORS.up, width: 1.5 }, fillcolor: "rgba(198, 244, 50, 0.15)" },
          decreasing: { line: { color: CHART_COLORS.down, width: 1.5 }, fillcolor: "rgba(255, 90, 100, 0.15)" },
          opacity: 0.85,
        },
        ...(pred.news ? [{
          type: "scatter" as const, mode: "lines+markers" as const, name: "News-adjusted (AI agent)",
          x: [last.date, ...pred.news.path.map((p) => p.date)],
          y: [last.close, ...pred.news.path.map((p) => p.price)],
          line: { color: CHART_COLORS.accent, width: 2, dash: "dash" as const }, marker: { size: 5 },
        }] : []),
      ]}
      layout={{
        uirevision: `${pred.coin_id}-${pred.horizon}`,
        margin: { l: 10, r: 70, t: 10, b: 40 },
        legend: { orientation: "h", x: 0, y: 1.08 },
        xaxis: { rangeslider: { visible: false } },
        yaxis: { side: "right", tickformat: last.close >= 1 ? ",.2f" : ".6~f" },
        shapes: [{
          type: "line", xref: "x", x0: last.date, x1: last.date, yref: "paper", y0: 0, y1: 1,
          line: { color: CHART_COLORS.muted, dash: "dash", width: 1 },
        }],
        annotations: [{
          x: last.date, xref: "x", y: 1, yref: "paper", xanchor: "left", yanchor: "top",
          text: " Forecast →", showarrow: false, font: { color: CHART_COLORS.accent, size: 12 },
        }],
      }}
    />
  );
}
