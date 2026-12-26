"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { House, Menu, PanelLeftClose, PanelLeftOpen, Plus, X } from "lucide-react";
import { APP_NAME } from "@/lib/app-info";
import { AccountMenu } from "./account-menu";
import { LevelRing, Mark } from "./brand";
import {
  currentRail,
  usePhone,
  useSidebarPref,
  useWide,
  writeSidebarPref,
} from "./sidebar-state";
import { TermTip } from "./term-tip";
import { ThemeSwitch } from "./theme-switch";
import { XpCounter } from "./xp-counter";

export interface ShellAdventure {
  id: string;
  name: string;
  completedSkills: number;
  skillCount: number;
}

export interface ShellData {
  name: string;
  totalXp: number;
  level: number;
  xpIntoLevel: number;
  xpForLevel: number;
  adventures: ShellAdventure[];
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/** What the phone's top bar calls the current page. */
function pageTitle(pathname: string, adventures: ShellAdventure[]): string {
  if (pathname === "/") return "Home";
  if (pathname.startsWith("/account")) return "Account";
  if (pathname.startsWith("/privacy")) return "Privacy notice";
  if (pathname.startsWith("/demo")) return "Demo";
  const match = /^\/adventures\/([^/]+)/.exec(pathname);
  if (match) return adventures.find((a) => a.id === match[1])?.name ?? "Adventure";
  return APP_NAME;
}

/**
 * The signed-in frame: a sidebar (open, a rail, or on a phone an overlay behind a
 * top bar's Menu button) beside the page. The open or rail choice is client-only.
 */
export function AppShell({ data }: { data: ShellData }) {
  const pathname = usePathname();
  const phone = usePhone();
  const wide = useWide();
  const pref = useSidebarPref();
  const [menuOpen, setMenuOpen] = useState(false);
  const [seenPath, setSeenPath] = useState(pathname);
  const asideRef = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  // A new page closes the overlay; leaving the phone width does too.
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setMenuOpen(false);
  }
  if (menuOpen && !phone) setMenuOpen(false);

  const rail = pref === "rail" || (pref !== "open" && !wide);
  const overlay = menuOpen && phone;
  const { level, xpIntoLevel, xpForLevel, totalXp } = data;
  const fraction = xpForLevel > 0 ? xpIntoLevel / xpForLevel : 0;

  // Keep the root's data-sidebar (set before the first paint) in step with the state.
  useEffect(() => {
    document.documentElement.setAttribute("data-sidebar", currentRail() ? "rail" : "open");
  }, [pref, wide]);

  // The page is rendered outside this component, so the overlay isolates it through the
  // content element's id.
  useEffect(() => {
    const content = document.getElementById("shell-content");
    if (!content) return;
    content.inert = overlay;
    return () => {
      content.inert = false;
    };
  }, [overlay]);

  const restoreFocus = useRef(false);
  const closeMenu = (restore: boolean) => {
    restoreFocus.current = restore;
    setMenuOpen(false);
  };

  // Focus moves into the overlay when it opens, and back to Menu when it is closed
  // (after the top bar is no longer inert).
  useEffect(() => {
    if (overlay) {
      closeButton.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      menuButton.current?.focus();
    }
  }, [overlay]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape" && overlay) {
        // One Esc closes one layer: a sheet behind the menu stays for the next one.
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (
        event.key === "[" &&
        !phone &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isTyping(event.target)
      ) {
        writeSidebarPref(rail ? "open" : "rail");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [overlay, phone, rail]);

  /** Tab stays inside the overlay. */
  const trapTab = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!overlay || event.key !== "Tab" || !asideRef.current) return;
    const items = [...asideRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.getClientRects().length > 0,
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !asideRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !asideRef.current.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  const levelLabel = `Level ${level}, ${xpIntoLevel} of ${xpForLevel} XP`;

  return (
    <>
      <header className="shell-topbar" inert={overlay}>
        <button
          ref={menuButton}
          type="button"
          className="topbar-menu"
          aria-haspopup="dialog"
          aria-expanded={overlay}
          aria-controls="shell-sidebar"
          onClick={() => setMenuOpen(true)}
        >
          <Menu aria-hidden="true" size={18} />
          Menu
        </button>
        <p className="topbar-title">{pageTitle(pathname, data.adventures)}</p>
        <span
          role="img"
          aria-label={levelLabel}
          title={levelLabel}
          data-testid="topbar-level"
          className="topbar-level"
        >
          <LevelRing level={level} fraction={fraction} size={32} />
        </span>
      </header>
      {overlay && (
        <div className="shell-backdrop" data-menu="open" onClick={() => closeMenu(true)} />
      )}
      <aside
        id="shell-sidebar"
        data-menu={overlay ? "open" : undefined}
        ref={asideRef}
        className="shell-sidebar"
        aria-label={overlay ? "Menu" : "Sidebar"}
        role={overlay ? "dialog" : undefined}
        aria-modal={overlay ? true : undefined}
        onKeyDown={trapTab}
        onClick={(e) => {
          // Choosing a link closes the overlay; the new page takes the focus.
          if (overlay && (e.target as HTMLElement).closest("a")) closeMenu(false);
        }}
      >
        <div className="sb-head">
          <Link href="/" className="sb-brand">
            <Mark />
            <span className="sb-label">{APP_NAME}</span>
          </Link>
          <button
            ref={closeButton}
            type="button"
            className="sb-icon-button sb-close"
            aria-label="Close menu"
            onClick={() => closeMenu(true)}
          >
            <X aria-hidden="true" size={18} />
          </button>
          <button
            type="button"
            className="sb-icon-button sb-collapse"
            aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
            title={rail ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            aria-expanded={!rail}
            aria-controls="shell-sidebar"
            onClick={() => writeSidebarPref(rail ? "open" : "rail")}
          >
            {rail ? (
              <PanelLeftOpen aria-hidden="true" size={18} />
            ) : (
              <PanelLeftClose aria-hidden="true" size={18} />
            )}
          </button>
        </div>

        <nav aria-label="Main" className="sb-nav">
          <Link
            href="/"
            className="sb-link"
            title="Home"
            aria-current={pathname === "/" ? "page" : undefined}
          >
            <House aria-hidden="true" size={16} className="sb-icon" />
            <span className="sb-label">Home</span>
          </Link>
          <p className="sb-heading">
            <span className="sb-label">Adventures</span>
          </p>
          <ul className="sb-list" aria-label="Adventures">
            {data.adventures.map((a) => {
              const href = `/adventures/${a.id}`;
              const exact = pathname === href;
              const inside = exact || pathname.startsWith(`${href}/`);
              return (
                <li key={a.id}>
                  <Link
                    href={href}
                    className="sb-link"
                    title={`${a.name}: ${a.completedSkills} of ${a.skillCount} Skills`}
                    aria-current={exact ? "page" : inside ? "true" : undefined}
                  >
                    <span className="sb-glyph" aria-hidden="true">
                      {a.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="sb-label sb-name">{a.name}</span>
                    <span className="sb-label sb-count">
                      {a.completedSkills}/{a.skillCount}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link href="/#new-adventure" className="sb-link" title="New Adventure">
            <Plus aria-hidden="true" size={16} className="sb-icon" />
            <span className="sb-label">New Adventure</span>
          </Link>
        </nav>

        <div className="sb-foot">
          <div className="sb-level" title={levelLabel}>
            <LevelRing level={level} fraction={fraction} size={36} />
            <div className="sb-level-text">
              <span className="sb-level-row">
                <span data-testid="header-level" className="sb-level-name sb-label">
                  Level {level}
                </span>
                <span className="sb-hide-rail">
                  <TermTip term="Level" />
                </span>
              </span>
              <span data-testid="header-xp-progress" className="sb-mono sb-label">
                {xpIntoLevel} / {xpForLevel} XP
              </span>
              <progress
                className="meter sb-hide-rail"
                aria-label="XP towards next Level"
                value={xpIntoLevel}
                max={xpForLevel}
              />
              <span className="sb-total sb-label">
                {/* One span, so the space between the two words is kept. */}
                <span>
                  <span className="sb-muted">Total </span>
                  <XpCounter totalXp={totalXp} />
                </span>
                <span className="sb-hide-rail">
                  <TermTip term="XP" />
                </span>
              </span>
            </div>
          </div>
          <ThemeSwitch variant="sidebar" />
          <AccountMenu name={data.name} />
        </div>
      </aside>
    </>
  );
}
