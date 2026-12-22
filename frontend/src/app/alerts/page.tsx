"use client";

import { useEffect, useState } from "react";
import CoinCell from "@/components/CoinCell";
import { CoinSelect, LoginPrompt, useCoinList } from "@/components/AccountBits";
import { authApi, type PriceAlert } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtPct, fmtPrice, fmtTime } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";

export default function AlertsPage() {
  const { user, token, ready } = useAuth();
  const coins = useCoinList();
  const q = usePolling<PriceAlert[] | null>(() => (token ? authApi.alerts(token) : Promise.resolve(null)), 30_000, !!token);
  const { reload } = q;
  useEffect(() => {
    reload();
  }, [token, reload]);

  const [coinId, setCoinId] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!ready) return null;
  if (!user || !token) {
    return (
      <>
        <div className="page-head"><div><h1>Price Alerts</h1></div></div>
        <LoginPrompt title="Get told when a price moves" text="Log in to set alerts like “BTC above $100,000”. They are checked after every market sync and saved to your account." />
      </>
    );
  }

  const coin = coins.find((c) => c.coin_id === coinId);
  const targetNum = Number(target);
  const direction: "above" | "below" = coin && targetNum < coin.current_price ? "below" : "above";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setFormError(null);
    try {
      await authApi.addAlert(token, { coin_id: coinId, direction, target_price: targetNum });
      await reload();
      setTarget("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add the alert");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!token) return;
    try {
      await authApi.deleteAlert(token, id);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  const alerts = q.data ?? [];
  const waiting = alerts.filter((a) => !a.triggered_at);
  const triggered = alerts.filter((a) => a.triggered_at);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Price Alerts</h1>
          <p>Checked against new prices after every market sync (about once a minute). You get a notification here when one fires.</p>
        </div>
      </div>

      {q.error && <div className="callout callout-error">Could not load your alerts ({q.error}).</div>}

      <form className="panel form-row" onSubmit={add}>
        <label><span>Coin</span><CoinSelect coins={coins} value={coinId} onChange={setCoinId} /></label>
        <label>
          <span>Target price (USD){coin ? ` · now ${fmtPrice(coin.current_price)}` : ""}</span>
          <input className="input" type="number" min="0" step="any" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. 100000" required />
        </label>
        <button className="btn btn-primary" disabled={busy || !coinId || !(targetNum > 0)}>
          {busy ? "Saving…" : coin && targetNum > 0 ? `Alert when ${coin.symbol.toUpperCase()} goes ${direction} ${fmtPrice(targetNum)}` : "Create alert"}
        </button>
        {formError && <div className="callout callout-error form-error">{formError}</div>}
      </form>

      <AlertTable title={`Waiting (${waiting.length})`} alerts={waiting} onDelete={remove} empty="No active alerts. Create one above." />
      {triggered.length > 0 && <AlertTable title={`Triggered (${triggered.length})`} alerts={triggered} onDelete={remove} empty="" />}
    </>
  );
}

function AlertTable({ title, alerts, onDelete, empty }: { title: string; alerts: PriceAlert[]; onDelete: (id: number) => void; empty: string }) {
  const done = alerts.some((a) => a.triggered_at);
  return (
    <div className="section">
      <div className="section-title">{title}</div>
      <div className="panel panel-tight">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="left">Coin</th>
                <th className="left">Condition</th>
                <th>Price now</th>
                <th>{done ? "Fired at" : "Distance"}</th>
                <th>{done ? "When" : "Created"}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {alerts.length === 0 && (
                <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 24 }}>{empty}</td></tr>
              )}
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className="left"><CoinCell image={a.image} name={a.name} symbol={a.symbol} /></td>
                  <td className="left">
                    <span className={`badge ${a.direction === "above" ? "badge-buy" : "badge-sell"}`}>{a.direction === "above" ? "▲ above" : "▼ below"}</span>{" "}
                    <span className="num">{fmtPrice(a.target_price)}</span>
                  </td>
                  <td className="num">{a.current_price != null ? fmtPrice(a.current_price) : "—"}</td>
                  <td className="num">
                    {a.triggered_at
                      ? a.triggered_price != null ? fmtPrice(a.triggered_price) : "—"
                      : a.current_price ? fmtPct((a.target_price / a.current_price - 1) * 100) : "—"}
                  </td>
                  <td className="num muted">{fmtTime(a.triggered_at ?? a.created_at)}</td>
                  <td><button className="btn btn-sm" onClick={() => onDelete(a.id)} aria-label={`Delete ${a.name} alert`}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
