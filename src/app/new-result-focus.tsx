"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Focuses the result heading inside it when its part becomes done on this visit,
 * once. Keep it mounted while the part is not done: seeing that change is how it
 * knows. A Conquered Adventure's victory summary takes focus instead.
 */
export function NewResultFocus({
  done,
  conquered,
  children,
}: {
  done: boolean;
  conquered: boolean;
  children: ReactNode;
}) {
  const [doneOnArrival] = useState(done);
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useEffect(() => {
    if (!done || doneOnArrival || conquered || focused.current) return;
    focused.current = true;
    ref.current?.querySelector<HTMLElement>(".result-heading")?.focus();
  }, [done, doneOnArrival, conquered]);
  return <div ref={ref}>{children}</div>;
}
