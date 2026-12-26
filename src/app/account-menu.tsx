"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { SignOutForm } from "./sign-out-form";

/**
 * The sidebar's account control: who is signed in, opening a panel with Account,
 * Privacy notice and Sign out. In the rail only the initial shows.
 */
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
        // Only the menu closes, not the phone overlay around it.
        e.preventDefault();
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
        title={name}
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
        <span className="account-name sb-hide-rail">{name}</span>
      </button>
      {/* Focusable, so a press inside it keeps the focus within the control. */}
      <div id="account-panel" className="account-panel" hidden={!open} tabIndex={-1}>
        <Link href="/account" className="menu-item" onClick={() => setOpen(false)}>
          Account
        </Link>
        <Link href="/privacy" className="menu-item" onClick={() => setOpen(false)}>
          Privacy notice
        </Link>
        <SignOutForm className="menu-item" />
      </div>
    </div>
  );
}
