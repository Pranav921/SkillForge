"use client";

import { useCallback, useEffect, type RefObject } from "react";

/**
 * Closing the inspector, for every place that shows one (the Adventure workspace and the
 * landing's example): Esc or the Close button clears the selection and focus returns to the
 * node or row that opened it. Every lookup stays inside `root`, so a hidden kept-alive page
 * with the same Skill ids is never matched.
 */
export function useInspectorClose(
  root: RefObject<HTMLElement | null>,
  selectedId: string | null,
  clear: () => void,
) {
  const close = useCallback(() => {
    if (!selectedId) return;
    const was = selectedId;
    clear();
    // Focus goes back to the node or row (once the inspector has gone). The landing holds
    // both the List and the map: the one that is shown gets the focus.
    requestAnimationFrame(() => {
      const found = root.current?.querySelectorAll<HTMLElement>(`[data-select-id="${was}"]`);
      const target = found && [...found].find((el) => el.getClientRects().length > 0);
      target?.focus({ preventScroll: true });
    });
  }, [root, selectedId, clear]);

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // The shortcuts help closes first; a kept-alive page that is hidden is not ours.
      if (event.key !== "Escape" || root.current?.querySelector(".map-help")) return;
      if (event.defaultPrevented || !root.current?.offsetParent) return;
      close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [root, selectedId, close]);

  return close;
}
