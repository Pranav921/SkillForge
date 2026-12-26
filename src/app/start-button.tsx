"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * A Starter Tree's Start button. While its form's request is pending it is
 * disabled and says so, so a second click can't start a second Adventure.
 */
export function StartButton({
  className,
  children,
  label,
}: {
  className: string;
  children: ReactNode;
  /** The full accessible name when the visible text is short. */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      aria-label={pending ? undefined : label}
    >
      {pending ? "Starting the Adventure…" : children}
    </button>
  );
}
