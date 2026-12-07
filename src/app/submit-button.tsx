"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** A submit button that is disabled, and says so, while its form's request is pending. */
export function SubmitButton({
  className,
  pendingLabel,
  children,
}: {
  className: string;
  pendingLabel: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingLabel : children}
    </button>
  );
}
