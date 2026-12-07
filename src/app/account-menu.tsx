"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { signOutAction } from "./auth-actions";
import { SubmitButton } from "./submit-button";

/** The header's account control: who is signed in, with "Account" and "Sign out". */
export function AccountMenu({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="account"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-expanded={open}
        aria-controls="account-panel"
        aria-label={`Account menu for ${name}`}
        onClick={(e) => {
          // Safari doesn't focus a clicked button, and closing relies on focus.
          e.currentTarget.focus();
          setOpen(!open);
        }}
      >
        {/* Drawn by CSS: as text it would be a visible label the button's name lacks. */}
        <span
          className="account-initial"
          data-initial={name.slice(0, 1).toUpperCase()}
          aria-hidden="true"
        />
        <span className="account-name">{name}</span>
      </button>
      {/* Focusable, so a press inside it keeps the focus within the control. */}
      <div id="account-panel" className="account-panel card" hidden={!open} tabIndex={-1}>
        <Link href="/account" className="underline" onClick={() => setOpen(false)}>
          Account
        </Link>
        <form action={signOutAction}>
          <SubmitButton className="btn btn-secondary btn-small" pendingLabel="Signing out…">
            Sign out
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
