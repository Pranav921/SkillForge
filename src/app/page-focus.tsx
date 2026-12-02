"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * After a client-side navigation, moves focus to the new page's `<h1>`, so the
 * keyboard and screen readers start on the new page. The first page load is left
 * alone. Pages kept hidden by `cacheComponents` stay in the DOM, so only a
 * visible heading counts; one that is still loading is waited for, unless the
 * Learner presses a key or a pointer button first.
 *
 * Render it after the page, so its effect runs after the page's own effects.
 *
 * Next.js's route announcer can still name the previous page. It reads
 * `document.title` only when the router tree changes and, if that is empty (here
 * most likely because the request-time title has not arrived), takes the first
 * `<h1>` in the DOM, even a hidden one. It has no setting for this, so focusing
 * the new heading is what gives screen readers the right name.
 */
export function PageFocus() {
  const pathname = usePathname();
  const focusedPath = useRef(pathname);

  useEffect(() => {
    if (focusedPath.current === pathname) return;
    focusedPath.current = pathname;
    const focusHeading = () => {
      const heading = [...document.querySelectorAll<HTMLElement>("main h1")].find(
        (h1) => h1.getClientRects().length > 0,
      );
      if (!heading) return false;
      heading.tabIndex = -1;
      // The router has already placed the scroll position.
      heading.focus({ preventScroll: true });
      return true;
    };
    if (focusHeading()) return;
    const stop = () => {
      observer.disconnect();
      window.removeEventListener("keydown", stop, true);
      window.removeEventListener("pointerdown", stop, true);
    };
    const observer = new MutationObserver(() => {
      if (focusHeading()) stop();
    });
    // Attributes too: streamed content is revealed by a style change.
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    window.addEventListener("keydown", stop, true);
    window.addEventListener("pointerdown", stop, true);
    return stop;
  }, [pathname]);

  return null;
}
