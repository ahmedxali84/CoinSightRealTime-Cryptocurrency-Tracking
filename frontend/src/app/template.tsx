"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/** Re-mounted on every route change: the new page eases in */
export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(ref.current, { autoAlpha: 0, y: 14, filter: "blur(6px)", duration: 0.6, ease: "power3.out", clearProps: "all" });
  });
  return <div ref={ref}>{children}</div>;
}
