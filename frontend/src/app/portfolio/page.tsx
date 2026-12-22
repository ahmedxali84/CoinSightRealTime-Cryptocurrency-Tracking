"use client";

import { useEffect, useState } from "react";
import CoinCell from "@/components/CoinCell";
import { CoinSelect, LoginPrompt, useCoinList } from "@/components/AccountBits";
import { authApi, type Portfolio } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtCompact, fmtPct, fmtPrice, tone } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";

const fmtQty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 8 });

export default function PortfolioPage() {
  const { user, token, ready } = useAuth();
  const coins = useCoinList();
  const q = usePolling<Portfolio | null>(() => (token ? authApi.portfolio(token) : Promise.resolve(null)), 30_000, !!token);
  const { reload } = q;
  useEffect(() => {
    reload();
  }, [token, reload]);

  const [coinId, setCoinId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [buyPrice, setBuyPrice] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const portfolio = q.data;

  if (!ready) return null;
  if (!user || !token) {
    return (
      <>
        <div className="page-head"><div><h1>Portfolio</h1></div></div>
        <LoginPrompt title="Track your crypto portfolio" text="Log in to record what you bought and see its live value and profit or loss. Your holdings are saved to your account." />
      </>
    );
  }

  function pickCoin(id: string) {
    setCoinId(id);
    const c = coins.find((x) => x.coin_id === id);
    if (c && !buyPrice) setBuyPrice(String(c.current_price));
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setFormError(null);
    try {
      await authApi.addHolding(token, { coin_id: coinId, quantity: Number(quantity), buy_price: Number(buyPrice), note: note || undefined });
      await reload();
      setQuantity("");
      setBuyPrice("");
      setNote("");
      setCoinId("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    if (!token) return;
    try {
      await authApi.deleteHolding(token, id);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  const t = portfolio?.totals;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Portfolio</h1>
          <p>Record each purchase; value and profit/loss update with every market sync. Saved to your account.</p>
        </div>
      </div>

      {q.error && <div className="callout callout-error">Could not load your portfolio ({q.error}).</div>}

      <div className="grid grid-3">
        <div className="panel">
          <div className="stat-label">Current value</div>
          <div className="stat-value num">{t ? fmtPrice(t.value) : "—"}</div>
          <div className="stat-sub">{portfolio?.holdings.length ?? 0} holdings</div>
        </div>
        <div className="panel">
          <div className="stat-label">Total invested</div>
          <div className="stat-value num">{t ? fmtPrice(t.cost) : "—"}</div>
          <div className="stat-sub">Quantity × buy price</div>
        </div>
        <div className="panel">
          <div className="stat-label">Profit / loss</div>
          <div className={`stat-value num ${t ? tone(t.pnl) : ""}`}>{t ? `${t.pnl >= 0 ? "+" : "-"}${fmtPrice(Math.abs(t.pnl))}` : "—"}</div>
          <div className={`stat-sub ${t?.pnl_pct != null ? tone(t.pnl_pct) : ""}`}>{t?.pnl_pct != null ? fmtPct(t.pnl_pct) : "No holdings yet"}</div>
        </div>
      </div>

      <form className="panel section form-row" onSubmit={add}>
        <label><span>Coin</span><CoinSelect coins={coins} value={coinId} onChange={pickCoin} /></label>
        <label><span>Quantity</span><input className="input" type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0.5" required /></label>
        <label><span>Buy price (USD)</span><input className="input" type="number" min="0" step="any" value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} placeholder="Price per coin" required /></label>
        <label className="grow"><span>Note (optional)</span><input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Binance, DCA" /></label>
        <button className="btn btn-primary" disabled={busy || !coinId}>{busy ? "Adding…" : "Add holding"}</button>
        {formError && <div className="callout callout-error form-error">{formError}</div>}
      </form>

      <div className="panel panel-tight section">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="left">Coin</th>
                <th>Quantity</th>
                <th>Buy price</th>
                <th>Price now</th>
                <th>Value</th>
                <th>P/L</th>
                <th>P/L %</th>
                <th className="left">Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {portfolio && portfolio.holdings.length === 0 && (
                <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 24 }}>No holdings yet. Add your first purchase above.</td></tr>
              )}
              {portfolio?.holdings.map((h) => (
                <tr key={h.id}>
                  <td className="left"><CoinCell image={h.image} name={h.name} symbol={h.symbol} /></td>
                  <td className="num">{fmtQty(h.quantity)}</td>
                  <td className="num">{fmtPrice(h.buy_price)}</td>
                  <td className="num">{h.current_price != null ? fmtPrice(h.current_price) : "—"}</td>
                  <td className="num">{fmtCompact(h.value)}</td>
                  <td className={`num ${tone(h.pnl)}`}>{h.pnl >= 0 ? "+" : "-"}{fmtCompact(Math.abs(h.pnl))}</td>
                  <td className={`num ${h.pnl_pct != null ? tone(h.pnl_pct) : ""}`}>{h.pnl_pct != null ? fmtPct(h.pnl_pct) : "—"}</td>
                  <td className="left muted note-cell" title={h.note ?? ""}>{h.note ?? ""}</td>
                  <td><button className="btn btn-sm" onClick={() => remove(h.id)} aria-label={`Delete ${h.name} holding`}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
