"use client";

import { Fragment, useMemo, useState } from "react";
import CoinCell from "@/components/CoinCell";
import { api, type Insight, type Risk, type Signal } from "@/lib/api";
import { fmtPct, fmtPrice, fmtTime, tone } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { useLivePrices, withLive } from "@/lib/useLivePrices";

const SIGNALS: Signal[] = ["Strong Buy", "Buy", "Hold", "Sell", "Strong Sell", "N/A"];
const RISKS: (Risk | "All")[] = ["All", "Low", "Medium", "High"];

const signalClass = (s: Signal) => `badge badge-${s === "N/A" ? "na" : s.toLowerCase().replace(" ", "-")}`;

function scoreColor(score: number) {
  if (score >= 58) return "var(--up)";
  if (score >= 42) return "var(--accent)";
  return "var(--down)";
}

export default function InsightsPage() {
  const q = usePolling(api.insights, 60_000);
  const live = useLivePrices();
  // Scores refresh each minute; price and 24h change tick every second
  const insights = useMemo(() => (q.data ? withLive(q.data, live.prices) : null), [q.data, live.prices]);

  const [signal, setSignal] = useState<Signal | "All">("All");
  const [risk, setRisk] = useState<Risk | "All">("All");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of insights ?? []) c[i.signal] = (c[i.signal] ?? 0) + 1;
    return c;
  }, [insights]);

  const picks = useMemo(
    () => (insights ?? []).filter((i) => i.score != null && (i.signal === "Strong Buy" || i.signal === "Buy")).slice(0, 6),
    [insights],
  );

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (insights ?? []).filter((i) =>
      (signal === "All" || i.signal === signal) &&
      (risk === "All" || i.risk === risk) &&
      (!s || i.name.toLowerCase().includes(s) || i.symbol.toLowerCase().includes(s)),
    );
  }, [insights, signal, risk, search]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Investment Insights</h1>
          <p>
            Every coin gets a 0–100 score from trend, momentum, RSI, a backtested 24h forecast,
            liquidity, size and volatility. Higher score = stronger technical setup right now.
          </p>
        </div>
        <span className="muted">Updated {fmtTime(q.updatedAt)}</span>
      </div>

      <div className="callout callout-warn">
        ⚠️ <b>Not financial advice.</b> These signals are generated automatically from short-term price data only — they ignore
        news, fundamentals and your personal situation. Crypto is highly volatile; never invest more than you can afford to lose,
        and do your own research.
      </div>

      {q.error && <div className="callout callout-error section">Backend not reachable ({q.error}).</div>}
      {!q.error && !insights && <div className="callout section">Scoring coins…</div>}

      {insights && (
        <>
          <div className="section">
            <div className="section-title">Top Picks Right Now</div>
            {picks.length === 0 ? (
              <div className="callout">No coin currently scores high enough for a Buy signal — the market looks weak. Holding off can be a valid choice too.</div>
            ) : (
              <div className="grid grid-3">
                {picks.map((p) => <PickCard key={p.coin_id} pick={p} />)}
              </div>
            )}
          </div>

          <div className="section">
            <div className="section-title">
              <span>All Coins</span>
              <div className="toolbar">
                <input className="input" placeholder="Search coin…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search coins" />
                <select className="select" value={risk} onChange={(e) => setRisk(e.target.value as Risk | "All")} aria-label="Risk filter">
                  {RISKS.map((r) => <option key={r} value={r}>{r === "All" ? "Any risk" : `${r} risk`}</option>)}
                </select>
              </div>
            </div>

            <div className="chips" style={{ marginBottom: 12 }}>
              <button className={`chip ${signal === "All" ? "active" : ""}`} onClick={() => setSignal("All")}>
                All<b>{insights.length}</b>
              </button>
              {SIGNALS.filter((s) => counts[s]).map((s) => (
                <button key={s} className={`chip ${signal === s ? "active" : ""}`} onClick={() => setSignal(s)}>
                  {s === "N/A" ? "Not rated" : s}<b>{counts[s]}</b>
                </button>
              ))}
            </div>

            <div className="panel panel-tight">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="left">Coin</th>
                      <th>Price</th>
                      <th>24h</th>
                      <th>7d</th>
                      <th>RSI</th>
                      <th className="left">Trend</th>
                      <th>Risk</th>
                      <th>Score</th>
                      <th>Signal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((i) => (
                      <Fragment key={i.coin_id}>
                        <tr className="clickable" onClick={() => setExpanded((e) => (e === i.coin_id ? null : i.coin_id))}>
                          <td className="left"><CoinCell image={i.image} name={i.name} symbol={i.symbol} /></td>
                          <td className="num">{fmtPrice(i.current_price)}</td>
                          <td className={`num ${tone(i.price_change_24h)}`}>{fmtPct(i.price_change_24h)}</td>
                          <td className={`num ${tone(i.price_change_7d)}`}>{fmtPct(i.price_change_7d)}</td>
                          <td className="num">{i.rsi != null ? i.rsi.toFixed(0) : "—"}</td>
                          <td className="left">{i.trend}</td>
                          <td className={`risk-${i.risk.toLowerCase()}`}>{i.risk}</td>
                          <td>
                            {i.score != null ? (
                              <span className="score">
                                <span className="score-bar"><span style={{ width: `${i.score}%`, background: scoreColor(i.score) }} /></span>
                                <span className="num">{i.score.toFixed(0)}</span>
                              </span>
                            ) : <span className="muted">—</span>}
                          </td>
                          <td><span className={signalClass(i.signal)}>{i.signal === "N/A" ? (i.category === "Stablecoin" ? "Stablecoin" : "N/A") : i.signal}</span></td>
                        </tr>
                        {expanded === i.coin_id && (
                          <tr>
                            <td colSpan={9} className="left" style={{ whiteSpace: "normal", background: "var(--panel-2)" }}>
                              <ul className="reasons">
                                {i.reasons.map((r) => <li key={r}>{r}</li>)}
                              </ul>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>Click a row to see why it got its score.</p>
          </div>
        </>
      )}
    </>
  );
}

function PickCard({ pick }: { pick: Insight }) {
  const score = pick.score ?? 0;
  return (
    <div className="panel pick-card">
      <div className="pick-top">
        <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
          <CoinCell image={pick.image} name={pick.name} symbol={pick.symbol} size={28} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className={signalClass(pick.signal)}>{pick.signal}</span>
            <span className={`risk-${pick.risk.toLowerCase()}`} style={{ fontSize: 12 }}>{pick.risk} risk</span>
          </div>
        </div>
        <div className="ring" style={{ "--p": score, "--c": scoreColor(score) } as React.CSSProperties}>
          <b className="num">{score.toFixed(0)}</b>
        </div>
      </div>
      <div className="pick-meta">
        <span><span className="muted">Price </span><span className="num">{fmtPrice(pick.current_price)}</span></span>
        <span><span className="muted">7d </span><span className={`num ${tone(pick.price_change_7d)}`}>{fmtPct(pick.price_change_7d)}</span></span>
        {pick.forecast_24h && (
          <span><span className="muted">24h forecast </span><span className={`num ${tone(pick.forecast_24h.predicted_change)}`}>{fmtPct(pick.forecast_24h.predicted_change)}</span></span>
        )}
      </div>
      <ul className="reasons">
        {pick.reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}
