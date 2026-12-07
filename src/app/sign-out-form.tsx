"use client";

import { useState } from "react";

/** A plain form post, so signing out loads a new document with nothing kept. */
export function SignOutForm({ className }: { className: string }) {
  const [pending, setPending] = useState(false);
  return (
    <form method="post" action="/auth/sign-out" onSubmit={() => setPending(true)}>
      <button type="submit" disabled={pending} className={className}>
        {pending ? "Signing out…" : "Sign out"}
      </button>
    </form>
  );
}
