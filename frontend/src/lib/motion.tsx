"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

/** True when the OS asks for less motion (animations and the 3D spin are turned off) */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** Number that counts up to its value, and glides to every new value after that */
export function CountUp({ value, format, duration = 1.6 }: { value: number | null | undefined; format: (n: number) => string; duration?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const current = useRef<{ v: number } | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const node = el.current;
    if (!node || value == null || !Number.isFinite(value)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!current.current || reduce) {
      // First value counts up from zero; later ones glide from the previous value
      if (reduce) {
        node.textContent = formatRef.current(value);
        current.current = { v: value };
        return;
      }
      current.current = { v: 0 };
    }
    const state = current.current;
    const tween = gsap.to(state, {
      v: value,
      duration: state.v === 0 ? duration : 0.8,
      ease: "power3.out",
      onUpdate: () => {
        node.textContent = formatRef.current(state.v);
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, duration]);

  return <span ref={el} className="num">{value == null ? "—" : format(0)}</span>;
}

/** WebGL available? (decided in the browser only) */
export function useWebGL() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      setOk(!!(canvas.getContext("webgl2") || canvas.getContext("webgl")));
    } catch {
      setOk(false);
    }
  }, []);
  return ok;
}
