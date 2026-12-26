"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useServerInsertedHTML } from "next/navigation";

/** The sidebar's open or rail choice lives in the browser only (never a cookie). */
export const SIDEBAR_KEY = "skillforge-sidebar";
const CHANGED = "skillforge-sidebar-change";
/**
 * Which frame this browser last showed ("workspace" or "public"). Only a hint for the
 * loading skeleton; the server decides the real frame from the session.
 */
export const SHELL_KEY = "skillforge-shell";

/** At or below this width the sidebar is an overlay behind a Menu button. */
export const PHONE_QUERY = "(max-width: 760px)";
/** Wider than this the sidebar starts open; at 761 to 1100 px it starts as a rail. */
export const WIDE_QUERY = "(min-width: 1101px)";

export type SidebarPref = "open" | "rail" | null;

/**
 * Runs in <head> before the first paint: sets data-sidebar ("open" or "rail") on the
 * root, so the sidebar's width is right from the first frame (the CSS reads it).
 */
const SIDEBAR_SCRIPT = `try{var p=localStorage.getItem("${SIDEBAR_KEY}");document.documentElement.setAttribute("data-sidebar",p==="rail"||(p!=="open"&&window.innerWidth<=1100)?"rail":"open")}catch(e){}try{document.documentElement.setAttribute("data-shell",localStorage.getItem("${SHELL_KEY}")==="workspace"?"workspace":"public")}catch(e){}`;

/** Rendered by the resolved frame: stores which frame it is, for the next visit. */
export function ShellHint({ shell }: { shell: "workspace" | "public" }) {
  useEffect(() => {
    document.documentElement.setAttribute("data-shell", shell);
    try {
      localStorage.setItem(SHELL_KEY, shell);
    } catch {
      // Storage may be blocked; the next visit then starts from the public frame.
    }
  }, [shell]);
  return null;
}

/** Puts the pre-paint script into the document head (once, on the server render). */
export function SidebarScript() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />;
  });
  return null;
}

function readPref(): SidebarPref {
  try {
    const v = localStorage.getItem(SIDEBAR_KEY);
    return v === "open" || v === "rail" ? v : null;
  } catch {
    return null;
  }
}

function subscribePref(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Stores the choice. */
export function writeSidebarPref(pref: "open" | "rail") {
  try {
    localStorage.setItem(SIDEBAR_KEY, pref);
  } catch {
    // Storage may be blocked; the choice then lasts until the next reload.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The stored choice, or null when the Learner has made none. */
export function useSidebarPref(): SidebarPref {
  return useSyncExternalStore(subscribePref, readPref, () => null);
}

function useMedia(query: string, server: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => server,
  );
}

/** Whether the sidebar is a rail now, read from the browser (never from a render). */
export function currentRail(): boolean {
  const pref = readPref();
  return pref === "rail" || (pref !== "open" && !window.matchMedia(WIDE_QUERY).matches);
}

export const usePhone = () => useMedia(PHONE_QUERY, false);
export const useWide = () => useMedia(WIDE_QUERY, true);
