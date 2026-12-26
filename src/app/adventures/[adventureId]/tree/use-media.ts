import { useSyncExternalStore } from "react";

/** True while the media query matches; false on the server and before hydration. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** A phone: 760 px or less. */
export const PHONE_QUERY = "(max-width: 760px)";
/** The inspector sits beside the canvas (over 1100 px) rather than over its edge. */
export const WIDE_QUERY = "(min-width: 1101px)";
