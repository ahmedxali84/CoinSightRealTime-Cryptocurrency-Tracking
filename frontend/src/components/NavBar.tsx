"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { api, REFRESH_EVENT } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const LINKS = [
  { href: "/", label: "Markets" },
  { href: "/predictions", label: "Predictions" },
  { href: "/insights", label: "Insights" },
  { href: "/agent", label: "AI Agent" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/alerts", label: "Alerts" },
];

export default function NavBar() {
  const pathname = usePathname();
  const { user, ready, secondsLeft, openAuth, logout } = useAuth();
  const linksRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);

  // Glass pill that glides to the active link
  useEffect(() => {
    const links = linksRef.current;
    const pill = indicatorRef.current;
    if (!links || !pill) return;
    const move = (instant: boolean) => {
      const active = links.querySelector<HTMLAnchorElement>("a.active");
      if (!active) {
        gsap.to(pill, { opacity: 0, duration: 0.2 });
        return;
      }
      const target = { x: active.offsetLeft, width: active.offsetWidth, opacity: 1 };
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (instant || reduce) gsap.set(pill, target);
      else gsap.to(pill, { ...target, duration: 0.55, ease: "power3.out" });
    };
    move(pill.style.opacity === "");
    const onResize = () => move(true);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [pathname]);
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
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
            <defs>
              <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#c6f432" />
                <stop offset="1" stopColor="#ffffff" />
              </linearGradient>
            </defs>
            <circle cx="16" cy="16" r="14.5" fill="none" stroke="url(#brand-grad)" strokeWidth="2.5" />
            <path d="M8 20 L13 14 L17 18 L24 10" fill="none" stroke="url(#brand-grad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Coin<span className="brand-accent">Sight</span></span>
        </Link>

        <nav className="nav-links" ref={linksRef}>
          <span className="nav-indicator" ref={indicatorRef} aria-hidden="true" />
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? "active" : ""}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="nav-actions">
          {status && <span className={`nav-status ${status.ok ? "up" : "down"}`} title={status.text}>{status.text}</span>}
          <button className="btn btn-sm" onClick={sync} disabled={syncing}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
          {ready && user && (
            <>
              <span className="nav-user" title={user.email}>
                <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
                <span className="nav-user-name">{user.name}</span>
              </span>
              <button className="btn btn-sm" onClick={logout}>Log out</button>
            </>
          )}
          {ready && !user && (
            <>
              {secondsLeft !== null && secondsLeft > 0 && (
                <span className="nav-trial num" title="Free preview time left - sign up to keep using CoinSight">
                  Free preview {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
                </span>
              )}
              <button className="btn btn-sm" onClick={() => openAuth("login")}>Log in</button>
              <button className="btn btn-primary btn-sm" onClick={() => openAuth("signup")}>Sign up</button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
