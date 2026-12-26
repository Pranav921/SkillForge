"use client";

import { CircleHelp } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { TERMS, type Term } from "@/lib/terms";

/** Between the trigger and its text, and between the text and the window's edges. */
const GAP = 4;
const EDGE = 8;

/**
 * A small button that shows what one of the app's words means. A click, tap, Enter
 * or Space opens it; the button again, Escape, or a click or focus elsewhere closes
 * it. The text is a popover, so nothing clips it, and it is placed inside the window.
 */
export function TermTip({
  term,
  children,
  className,
  above = false,
}: {
  term: Term;
  /** Visible text on the button, before the help icon. */
  children?: ReactNode;
  className?: string;
  /** Prefer the space above the button, to keep what is below it uncovered. */
  above?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!open || !trigger || !panel) return;
    panel.showPopover();
    const place = () => {
      const t = trigger.getBoundingClientRect();
      // Measured at the left edge, where the text has all the room it can take, so its
      // size does not change when it is moved.
      panel.style.left = `${EDGE}px`;
      panel.style.top = "0px";
      const { offsetWidth: width, offsetHeight: height } = panel;
      const below = t.bottom + GAP;
      const over = t.top - GAP - height;
      const fitsBelow = below + height <= window.innerHeight - EDGE;
      const fitsOver = over >= EDGE;
      const useOver = above ? fitsOver : !fitsBelow && fitsOver;
      const right = document.documentElement.clientWidth - width - EDGE;
      // Never over the sidebar: the left bound is the content area's edge.
      const contentLeft = trigger.closest(".shell-content")?.getBoundingClientRect().left ?? 0;
      const left = Math.max(EDGE, contentLeft + EDGE);
      panel.style.top = `${useOver ? over : below}px`;
      panel.style.left = `${Math.max(left, Math.min(t.left + (t.width - width) / 2, right))}px`;
    };
    place();
    // It stays attached to its button while anything scrolls or the window changes.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    // A late font or content change that moves the button moves the text with it.
    const observer = new ResizeObserver(place);
    observer.observe(document.body);
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) place();
    });
    return () => {
      live = false;
      observer.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
  }, [open, above]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: Event) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only the explanation closes, not the full-screen graph around it.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("focusin", onOutside);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("focusin", onOutside);
      document.removeEventListener("keydown", onKeyDown, true);
      // A preserved page that is shown again must not come back with it open.
      setOpen(false);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="term-tip">
      <button
        ref={triggerRef}
        type="button"
        className={className ? `term-tip-trigger ${className}` : "term-tip-trigger"}
        aria-label={`What is ${term}?`}
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {children}
        <CircleHelp aria-hidden="true" size={16} />
      </button>
      <span ref={panelRef} id={id} popover="manual" className="term-tip-panel">
        {open ? TERMS[term] : null}
      </span>
    </span>
  );
}
