"use client";

import { useEffect, useState } from "react";
import { api, type Coin } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Shown instead of a members-only page to guests */
export function LoginPrompt({ title, text }: { title: string; text: string }) {
  const { openAuth } = useAuth();
  return (
    <div className="panel login-prompt">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => openAuth("signup")}>Sign up free</button>
        <button className="btn" onClick={() => openAuth("login")}>Log in</button>
      </div>
    </div>
  );
}

/** The top-100 coins, loaded once, for coin pickers */
export function useCoinList() {
  const [coins, setCoins] = useState<Coin[]>([]);
  useEffect(() => {
    api.coins().then((c) => setCoins([...c].sort((a, b) => a.market_cap_rank - b.market_cap_rank))).catch(() => undefined);
  }, []);
  return coins;
}

export function CoinSelect({ coins, value, onChange }: { coins: Coin[]; value: string; onChange: (id: string) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Coin" required>
      <option value="" disabled>{coins.length ? "Choose a coin…" : "Loading coins…"}</option>
      {coins.map((c) => (
        <option key={c.coin_id} value={c.coin_id}>{c.symbol.toUpperCase()} — {c.name}</option>
      ))}
    </select>
  );
}
