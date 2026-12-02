"use client";

import { useState } from "react";

/**
 * The header's XP total. When the total rises, the element is re-keyed so the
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
