"use client";

import { useEffect, useState } from "react";
import { API_URL } from "./api";

export type LiveTicker = {
  price: number;
  high_24h: number;
  low_24h: number;
  change_24h: number;
  ts: number;
};

const OFFLINE_AFTER_MS = 5000;

type LiveState = {
  connected: boolean;
  prices: Record<string, LiveTicker>;
  updatedAt: Date | null;
};

/** Per-second prices from the backend's /api/live stream (Server-Sent Events). Pausing keeps the last prices. */
export function useLivePrices(enabled = true) {
  const [state, setState] = useState<LiveState>({ connected: false, prices: {}, updatedAt: null });

  useEffect(() => {
    if (!enabled) return;
    const source = new EventSource(`${API_URL}/api/live`);
    let lastMessage = Date.now();
    source.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data) as { connected: boolean; prices: Record<string, LiveTicker> };
        lastMessage = Date.now();
        setState({ connected: msg.connected, prices: msg.prices, updatedAt: new Date() });
      } catch {
        // ignore malformed frame
      }
    };
    // The server closes each stream every 30s and EventSource reconnects within a second,
    // so only report "offline" if nothing has arrived for a while
    const watchdog = setInterval(() => {
      if (Date.now() - lastMessage > OFFLINE_AFTER_MS) setState((s) => (s.connected ? { ...s, connected: false } : s));
    }, 1000);
    return () => {
      clearInterval(watchdog);
      source.close();
    };
  }, [enabled]);

  return state;
}

/** Overlay live price + 24h change onto anything with a coin_id */
export function withLive<T extends { coin_id: string; current_price: number; price_change_24h: number }>(
  items: T[],
  prices: Record<string, LiveTicker>,
): T[] {
  return items.map((item) => {
    const t = prices[item.coin_id];
    return t ? { ...item, current_price: t.price, price_change_24h: t.change_24h } : item;
  });
}
