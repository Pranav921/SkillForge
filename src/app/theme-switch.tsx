"use client";

import { useRef, useSyncExternalStore } from "react";
import { useServerInsertedHTML } from "next/navigation";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";

/** The Learner's choice lives in the browser only (never a cookie), under this key. */
const KEY = "skillforge-theme";
const CHANGED = "skillforge-theme-change";

type Choice = "system" | "light" | "dark";
const CHOICES: { value: Choice; label: string; Icon: LucideIcon }[] = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

/** Runs in <head> before the first paint: applies a stored choice as data-theme. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

/** Puts the pre-paint script into the document head (once, on the server render). */
export function ThemeScript() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
  });
  return null;
}

function read(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function subscribe(onChange: () => void) {
  // Another tab's choice arrives as a storage event: show it here too, not only in the radio.
  const onStorage = () => {
    const stored = read();
    const root = document.documentElement;
    if (stored === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", stored);
    onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Stores the choice and sets (or removes) data-theme at once. "System" removes both. */
function choose(choice: Choice) {
  const root = document.documentElement;
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage may be blocked; the page still switches for this visit.
  }
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * System / Light / Dark: a radio group. "text" shows the words; "icons" shows icons
 * (the words stay as the names); "sidebar" shows words, and icons in the rail.
 */
export function ThemeSwitch({
  variant = "text",
  labelledBy,
}: {
  variant?: "text" | "icons" | "sidebar";
  /** The id of a visible heading that names the group, instead of "Theme". */
  labelledBy?: string;
}) {
  const current = useSyncExternalStore(subscribe, read, () => "system" as Choice);
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : "Theme"}
      aria-labelledby={labelledBy}
      className={`theme-switch theme-switch-${variant}`}
    >
      {CHOICES.map(({ value, label, Icon }) => (
        <label key={value} className="theme-option" title={`${label} theme`}>
          <input
            type="radio"
            name={labelledBy ? `skillforge-theme-${labelledBy}` : "skillforge-theme"}
            value={value}
            checked={current === value}
            onChange={() => choose(value)}
          />
          <span className="theme-face">
            <Icon aria-hidden="true" size={16} className="theme-icon" />
            <span className="theme-label">{label}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
