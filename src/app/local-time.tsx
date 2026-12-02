"use client";

import { useSyncExternalStore } from "react";
import { formatLocalDate, formatLocalTime } from "@/lib/format-time";

const subscribe = () => () => {};

/**
 * A timestamp in the browser's time zone. The server does not know that zone, so it
 * (and hydration) shows labelled UTC, and the browser then renders the local time.
 */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => formatLocalTime(new Date(iso), new Date()),
    () => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`,
  );
  return <time dateTime={iso}>{text}</time>;
}

/** The date alone, in the browser's time zone; the UTC date until then. */
export function LocalDate({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    subscribe,
    () => formatLocalDate(new Date(iso)),
    () => `${iso.slice(0, 10)} UTC`,
  );
  return <time dateTime={iso}>{text}</time>;
}
