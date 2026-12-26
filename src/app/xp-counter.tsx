"use client";

import { useEffect, useRef, useState } from "react";

const COUNT_MS = 600;

/**
 * A number that counts up from 0 once, over 600 ms, when it first shows. The final
 * value is the element's text from the first render (so screen readers and a page
 * without motion see it at once); the animation only rewrites the text meanwhile. It
 * is instant under reduced motion and never plays again when a kept page is shown again.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const played = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || played.current) return;
    if (value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      played.current = true;
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - (1 - t) ** 3;
      el.textContent = String(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      // Marked at the end, so a development double-run still plays it.
      else played.current = true;
    };
    el.textContent = "0";
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = String(value);
    };
  }, [value]);
  return (
    <span ref={ref} className={className} data-testid="count-up">
      {value}
    </span>
  );
}

/**
 * The sidebar's XP total. When the total rises, the element is re-keyed so the
 * CSS animation (`xp-gain`) plays once; under reduced motion the CSS defines no
 * animation, so only the updated value shows.
 */
export function XpCounter({ totalXp }: { totalXp: number }) {
  const [previous, setPrevious] = useState(totalXp);
  const [gains, setGains] = useState(0);
  if (totalXp !== previous) {
    setPrevious(totalXp);
    if (totalXp > previous) setGains(gains + 1);
  }
  return (
    <span
      key={gains}
      data-testid="header-xp"
      className={gains > 0 ? "xp-gain" : undefined}
    >
      {totalXp} XP
    </span>
  );
}
