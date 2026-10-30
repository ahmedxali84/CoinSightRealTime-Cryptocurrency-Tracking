"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { api, REFRESH_EVENT } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Markets" },
  { href: "/predictions", label: "Predictions" },
  { href: "/insights", label: "Insights" },
  { href: "/agent", label: "AI Agent" },
];

export default function NavBar() {
  const pathname = usePathname();
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function sync() {
    setSyncing(true);
    setStatus(null);
    try {
      await api.sync();
      setStatus({ ok: true, text: "Synced" });
      window.dispatchEvent(new Event(REFRESH_EVENT));
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "Sync failed" });
    } finally {
      setSyncing(false);
      setTimeout(() => setStatus(null), 4000);
    }
  }

  return (
    <header className="nav">
      <div className="nav-inner">
        <Link href="/" className="brand">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
            <path d="M8 20 L13 14 L17 18 L24 10" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Coin<span className="brand-accent">Sight</span></span>
        </Link>

        <nav className="nav-links">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? "active" : ""}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="nav-actions">
          {status && <span className={`nav-status ${status.ok ? "up" : "down"}`} title={status.text}>{status.text}</span>}
          <button className="btn btn-primary btn-sm" onClick={sync} disabled={syncing}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
      </div>
    </header>
  );
}
