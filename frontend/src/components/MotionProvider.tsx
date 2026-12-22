"use client";

import { useEffect } from "react";
import gsap from "gsap";

// Elements that flip up into place the first time they scroll into view (on every page)
const REVEAL = ".page-head, .panel, .callout, .section-title, .login-prompt";
// Cards that tilt in 3D under the mouse
const TILT = ".grid-3 > .panel, .grid-4 > .panel, .hero-stat, .tilt";
const SKIP = ".modal, .toasts, .hero";

/**
 * Page-wide motion without touching each page:
 * - reveal: new matching elements (also ones rendered later, after data loads) animate in on scroll
 * - tilt: cards follow the mouse in 3D with a light sheen (--mx / --my drive .panel::after)
 * Everything is off when the OS asks for reduced motion.
 */
export default function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const main = document.querySelector("main");
    if (!main) return;

    // ---------- reveal ----------
    let queue: Element[] = [];
    let flush = 0;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          queue.push(e.target);
        }
        if (queue.length && !flush) {
          flush = requestAnimationFrame(() => {
            gsap.to(queue, {
              autoAlpha: 1,
              y: 0,
              rotationX: 0,
              duration: 0.9,
              ease: "power3.out",
              stagger: 0.06,
              clearProps: "transform,opacity,visibility",
            });
            queue = [];
            flush = 0;
          });
        }
      },
      { rootMargin: "0px 0px -6% 0px" },
    );

    const prepare = (root: ParentNode) => {
      const found = root instanceof Element && root.matches(REVEAL) ? [root, ...root.querySelectorAll(REVEAL)] : [...root.querySelectorAll(REVEAL)];
      for (const el of found) {
        if ((el as HTMLElement).dataset.rv || el.closest(SKIP)) continue;
        // Nested panels animate with their parent
        if (el.parentElement?.closest(".panel")) continue;
        (el as HTMLElement).dataset.rv = "1";
        gsap.set(el, { autoAlpha: 0, y: 30, rotationX: -10, transformPerspective: 1000, transformOrigin: "50% 0%" });
        io.observe(el);
      }
    };
    prepare(main);
    const mo = new MutationObserver((records) => {
      for (const r of records) r.addedNodes.forEach((n) => n.nodeType === 1 && prepare(n as Element));
    });
    mo.observe(main, { childList: true, subtree: true });

    // ---------- tilt ----------
    let current: HTMLElement | null = null;
    const reset = (el: HTMLElement) => {
      el.classList.remove("is-tilting");
      gsap.to(el, { rotationX: 0, rotationY: 0, y: 0, duration: 0.7, ease: "power3.out", clearProps: "transform" });
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = (e.target as Element | null)?.closest?.(TILT) as HTMLElement | null;
      if (current && current !== el) reset(current);
      current = el;
      if (!el || el.dataset.rv && gsap.isTweening(el)) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.classList.add("is-tilting");
      el.style.setProperty("--mx", `${(x + 0.5) * 100}%`);
      el.style.setProperty("--my", `${(y + 0.5) * 100}%`);
      gsap.to(el, { rotationY: x * 9, rotationX: -y * 9, y: -4, transformPerspective: 900, duration: 0.5, ease: "power3.out", overwrite: "auto" });
    };
    const onLeave = () => {
      if (current) reset(current);
      current = null;
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(flush);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      // Never leave anything hidden if motion is switched off
      gsap.set(main.querySelectorAll("[data-rv]"), { clearProps: "all" });
    };
  }, []);

  return <>{children}</>;
}
