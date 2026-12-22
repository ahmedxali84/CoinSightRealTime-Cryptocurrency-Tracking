"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { OrbitCoin } from "@/components/three/HeroScene";
import { CountUp, useReducedMotion, useWebGL } from "@/lib/motion";
import { fmtCompact, fmtPct } from "@/lib/format";

gsap.registerPlugin(useGSAP);

// three.js is large and browser-only: load it after the page, never on the server
const HeroScene = dynamic(() => import("@/components/three/HeroScene"), {
  ssr: false,
  loading: () => null,
});

type Props = {
  totalMarketCap?: number;
  volume24h?: number;
  btcDominance?: number;
  gainers?: number;
  losers?: number;
  coins: (OrbitCoin & { price: number })[];
  liveControl: React.ReactNode;
  onExplore: () => void;
};

export default function MarketHero({ totalMarketCap, volume24h, btcDominance, gainers, losers, coins, liveControl, onExplore }: Props) {
  const root = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const webgl = useWebGL();

  useGSAP(
    () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
      tl.from(".eyebrow", { autoAlpha: 0, y: 16, duration: 0.7 })
        .from(".hero h1 .line > span", { yPercent: 115, rotationX: -40, transformOrigin: "50% 100%", duration: 1.1, stagger: 0.12 }, "-=0.4")
        .from(".hero-sub", { autoAlpha: 0, y: 18, duration: 0.8 }, "-=0.7")
        .from(".hero-actions > *", { autoAlpha: 0, y: 18, duration: 0.7, stagger: 0.08 }, "-=0.6")
        .from(".hero-stat", { autoAlpha: 0, y: 24, rotationX: -25, transformPerspective: 800, duration: 0.9, stagger: 0.08 }, "-=0.55")
        .from(".hero-visual", { autoAlpha: 0, scale: 0.92, duration: 1.6, ease: "expo.out" }, 0.1);
    },
    { scope: root },
  );

  const breadth = gainers != null && losers != null && gainers + losers > 0 ? (gainers / (gainers + losers)) * 100 : null;

  return (
    <section className="hero" ref={root}>
      <div className="hero-copy">
        <span className="eyebrow"><span className="live-dot" style={{ background: "var(--up)" }} /> Live crypto intelligence</span>
        <h1>
          <span className="line"><span>Read the market</span></span>
          <span className="line"><span className="grad-text">before it moves.</span></span>
        </h1>
        <p className="hero-sub">
          Top 100 coins streaming every second, forecasts with a backtest, and an AI agent reading the news for you.
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={onExplore}>Explore markets</button>
          <Link href="/predictions" className="btn">See predictions →</Link>
          {liveControl}
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <span>Market cap</span>
            <b><CountUp value={totalMarketCap} format={fmtCompact} /></b>
          </div>
          <div className="hero-stat">
            <span>24h volume</span>
            <b><CountUp value={volume24h} format={fmtCompact} /></b>
          </div>
          <div className="hero-stat">
            <span>{breadth != null ? "Coins up today" : "BTC dominance"}</span>
            <b>
              {breadth != null
                ? <CountUp value={breadth} format={(n) => `${n.toFixed(0)}%`} />
                : <CountUp value={btcDominance} format={(n) => `${n.toFixed(1)}%`} />}
            </b>
          </div>
        </div>
      </div>

      <div className="hero-visual">
        {webgl === false ? <div className="hero-fallback">B</div> : webgl && <HeroScene coins={coins} reducedMotion={reduced} />}
      </div>

      {coins.length > 0 && (
        <div className="hero-ticker" aria-hidden="true">
          {coins.slice(0, 5).map((c) => (
            <span key={c.symbol}>
              <b>{c.symbol}</b> <span className={c.change >= 0 ? "up" : "down"}>{fmtPct(c.change)}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
