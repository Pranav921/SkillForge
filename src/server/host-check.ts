// The defence against DNS rebinding. A hostile website can point its own
// hostname at 127.0.0.1; its requests then carry an Origin that matches their
// Host, so the origin checks pass. Only the Host name gives it away, so
// `src/proxy.ts` refuses every name that is not allowed here. An IP literal is
// always allowed: rebinding needs a hostname the attacker controls.

import { isIPv4, isIPv6 } from "node:net";

/** `name` or `[IPv6 address]`, with an optional port. */
const HOST_HEADER = /^(?:\[([^\]]*)\]|([^:[\]]+))(?::\d*)?$/;

/**
 * True when the `Host` header names `localhost`, an IPv4 or IPv6 literal, or
 * one of `extraNames` (comma-separated).
 */
export function isAllowedHost(host: string | null, extraNames = ""): boolean {
  const match = host === null ? null : HOST_HEADER.exec(host);
  if (!match) return false;
  const [, bracketed, name] = match;
  if (bracketed !== undefined) return isIPv6(bracketed);
  const wanted = name.toLowerCase();
  if (wanted === "localhost" || isIPv4(wanted)) return true;
  return extraNames.split(",").some((extra) => extra.trim().toLowerCase() === wanted);
}

/**
 * The names allowed besides the local ones: `SKILLFORGE_ALLOWED_HOSTS`, and on
 * Vercel the deployment's own host names (Vercel gives them without a protocol).
 */
export function extraHostNames(env: Record<string, string | undefined>): string {
  const own = env.VERCEL
    ? [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
    : [];
  return [env.SKILLFORGE_ALLOWED_HOSTS, ...own].filter(Boolean).join(",");
}
