/** What the app knows about the signed-in person. Only `id` is ever stored. */
export interface SignedInUser {
  /** The verified user id: the Learner id. */
  id: string;
  /** A first name or an initial, for the header. Never an email address. */
  name: string;
  /** The OAuth provider in the verified claims, shown on `/account`. */
  provider?: string;
}

const firstWord = (value: unknown) =>
  typeof value === "string" ? value.trim().split(/\s+/)[0].slice(0, 40) : "";

/** The only sign-in providers accepted (ADR-0007), whatever the dashboard allows. */
const PROVIDERS = ["google", "github"];

/**
 * The user of verified claims, or null when they name no signed-in user or the
 * account was not made with Google or GitHub.
 */
export function userFromClaims(claims: unknown): SignedInUser | null {
  if (typeof claims !== "object" || claims === null) return null;
  const { sub, email, user_metadata, is_anonymous } = claims as Record<string, unknown>;
  if (typeof sub !== "string" || !sub || sub.length > 100 || is_anonymous === true) return null;
  const meta = (typeof user_metadata === "object" && user_metadata) || {};
  const { full_name, name, user_name } = meta as Record<string, unknown>;
  const given = [full_name, name, user_name]
    .map(firstWord)
    // Some providers fill a name field with the email address.
    .find((word) => word && !word.includes("@"));
  const initial = typeof email === "string" ? email.slice(0, 1).toUpperCase() : "";
  const { provider } = ((claims as Record<string, unknown>).app_metadata ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof provider !== "string" || !PROVIDERS.includes(provider)) return null;
  return { id: sub, name: given || initial || "?", provider };
}
