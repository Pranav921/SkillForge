// Where to go after signing in. `next` comes from the request, so only a path
// on this app's own origin is accepted.

const PLACEHOLDER_ORIGIN = "http://app.invalid";
const MAX_LENGTH = 2_000;

/** Starts with one `/`: not `//` or `/\`, which a browser reads as another host. */
const isOwnPath = (value: string) => /^\/(?![/\\])/.test(value);

/** `next` as a normalised same-origin path, otherwise `/`. */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string" || next.length > MAX_LENGTH || !isOwnPath(next)) return "/";
  // A browser drops tabs and newlines from a URL, which could turn `/<tab>/x` into `//x`.
  if (/\p{Cc}/u.test(next)) return "/";
  const url = new URL(next, PLACEHOLDER_ORIGIN);
  const path = `${url.pathname}${url.search}${url.hash}`;
  // Resolving dot segments can produce `//host`, so the result is checked too.
  return url.origin === PLACEHOLDER_ORIGIN && isOwnPath(path) ? path : "/";
}

/** The sign-in page, returning to `next` afterwards. */
export function signInPath(next: string): string {
  return `/sign-in?next=${encodeURIComponent(safeNextPath(next))}`;
}
