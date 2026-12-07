// Which auth provider this server uses. Everything comes from server
// environment variables; nothing a request carries can choose it.

import "server-only";
import { hostedEnvironment } from "../ai/config";

export const AUTH_ENV = {
  provider: "SKILLFORGE_AUTH_PROVIDER",
  /** Must also be set before the `test` provider is honoured. */
  testFlag: "SKILLFORGE_AUTH_TEST_ENABLED",
  supabaseUrl: "NEXT_PUBLIC_SUPABASE_URL",
  publishableKey: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
} as const;

export type AuthConfig =
  | { mode: "supabase"; url: string; publishableKey: string }
  | { mode: "test" }
  /** Nobody can sign in, so every protected route stays refused. */
  | { mode: "unconfigured" };

export type AuthEnv = Record<string, string | undefined>;

export interface AuthLogger {
  warn(message: string): void;
}

const logged = new Set<string>();
/** The config is read on every request, so each refusal is logged once. */
const consoleOnce: AuthLogger = {
  warn: (message) => {
    if (logged.has(message)) return;
    logged.add(message);
    console.warn(`[skillforge:auth] ${message}`);
  },
};

export interface LoadAuthOptions {
  logger?: AuthLogger;
  /** Overrides detection of a production build (default: NODE_ENV === "production"). */
  productionBuild?: boolean;
}

/**
 * Never throws. `test` is test-only: it needs its flag, and is refused in a
 * production build and in a hosted environment. A refusal never falls back to
 * another provider.
 */
export function loadAuthConfig(
  env: AuthEnv = process.env,
  options: LoadAuthOptions = {},
): AuthConfig {
  const logger = options.logger ?? consoleOnce;
  const refuse = (reason: string): AuthConfig => {
    logger.warn(`Sign-in is unavailable: ${reason}`);
    return { mode: "unconfigured" };
  };

  const provider = env[AUTH_ENV.provider]?.trim() || "supabase";
  if (provider === "test") {
    if (options.productionBuild ?? env.NODE_ENV === "production") {
      return refuse("The test auth provider is refused in a production build.");
    }
    if (hostedEnvironment(env)) {
      return refuse("The test auth provider is refused in a hosted deployment environment.");
    }
    if (env[AUTH_ENV.testFlag]?.trim() !== "1") {
      return refuse(`The test auth provider needs ${AUTH_ENV.testFlag}=1 (a test-only flag).`);
    }
    return { mode: "test" };
  }
  if (provider !== "supabase") {
    return refuse(`${AUTH_ENV.provider} has an unknown value; expected supabase or test.`);
  }

  const url = env[AUTH_ENV.supabaseUrl]?.trim();
  const publishableKey = env[AUTH_ENV.publishableKey]?.trim();
  if (!url || !publishableKey) return { mode: "unconfigured" };
  return { mode: "supabase", url, publishableKey };
}

/** Cookies are `Secure` everywhere except local development over plain HTTP. */
export function sessionCookieOptions(env: AuthEnv = process.env) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: !(env.NODE_ENV === "development" && !hostedEnvironment(env)),
    path: "/",
  };
}
