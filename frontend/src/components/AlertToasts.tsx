"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { authApi, type PriceAlert } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtPrice } from "@/lib/format";

const POLL_MS = 60_000;
const seenKey = (userId: number) => `coinsight:seen-alerts:${userId}`;

function readSeen(userId: number): number[] {
  try {
    const ids = JSON.parse(localStorage.getItem(seenKey(userId)) ?? "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

/** Pops a notification for every price alert that fired and the user has not dismissed yet */
export default function AlertToasts() {
  const { user, token } = useAuth();
  const [toasts, setToasts] = useState<PriceAlert[]>([]);

  useEffect(() => {
    if (!user || !token) {
      setToasts([]);
      return;
    }
    let cancelled = false;
    const check = async () => {
      try {
        const alerts = await authApi.alerts(token);
        if (cancelled) return;
        const seen = new Set(readSeen(user.id));
        setToasts(alerts.filter((a) => a.triggered_at && !seen.has(a.id)).slice(0, 3));
      } catch {
        // backend unreachable - try again next time
      }
    };
    check();
    const id = setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [user, token]);

  const dismiss = useCallback(
    (alertId: number) => {
      if (!user) return;
      const seen = readSeen(user.id);
      localStorage.setItem(seenKey(user.id), JSON.stringify([...seen, alertId].slice(-500)));
      setToasts((t) => t.filter((a) => a.id !== alertId));
    },
    [user],
  );

  if (!toasts.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((a) => (
        <div className="toast" key={a.id}>
          <div className="toast-body">
            <b>🔔 {a.symbol.toUpperCase()} {a.direction === "above" ? "rose above" : "fell below"} {fmtPrice(a.target_price)}</b>
            <span className="muted">
              Price at alert: {a.triggered_price != null ? fmtPrice(a.triggered_price) : "—"} ·{" "}
              <Link href="/alerts" onClick={() => dismiss(a.id)}>View alerts</Link>
            </span>
          </div>
          <button className="modal-close toast-close" onClick={() => dismiss(a.id)} aria-label="Dismiss">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
