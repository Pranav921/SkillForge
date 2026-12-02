/** A date alone in the runtime's own time zone: "Nov 28, 2026". */
export function formatLocalDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * A time in the runtime's own time zone: "Today, 9:46 PM" or "Nov 28, 9:46 PM",
 * with the year only when it is not the current one.
 */
export function formatLocalTime(date: Date, now: Date): string {
  const time = date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    // Newer ICU data puts a narrow no-break space before AM and PM.
    .replace(/ /g, " ");
  if (date.toDateString() === now.toDateString()) return `Today, ${time}`;
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
  return `${day}, ${time}`;
}
