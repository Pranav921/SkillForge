// Checks the settings a deployed server cannot work without. Only production
// builds are checked. A log line names a variable and never repeats its value.

import "server-only";
import { CA_SETTING, databaseTls } from "../../scripts/lib/db-tls.mjs";
import { SECRET_KEY_ENV, secretKeyProblem } from "./auth/admin";

export type RuntimeEnv = Record<string, string | undefined>;

export const REQUIRED_SETTINGS = [
  "SKILLFORGE_DATABASE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  SECRET_KEY_ENV,
  "CRON_SECRET",
] as const;

const ADMIN_URL_SETTING = "SKILLFORGE_DATABASE_ADMIN_URL";
const MIN_CRON_SECRET_LENGTH = 16;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parsed(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * The app logs in as `skillforge_app` only (through a pooler: `skillforge_app.<ref>`),
 * and never asks for an unencrypted connection to a hosted server. A hosted
 * server must also be verifiable; if not, the certificate setting is at fault.
 */
function databaseProblems(value: string, caCert: string | undefined) {
  const url = parsed(value);
  if (
    !url ||
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    url.hostname === ""
  ) {
    return { url: true, ca: false };
  }
  const { refused } = databaseTls(value, caCert);
  return {
    url: !/^skillforge_app(\.[a-z0-9]+)?$/.test(url.username) || refused === "url",
    ca: refused === "ca",
  };
}

/** HTTPS, or a local Supabase over HTTP. */
function isSupabaseUrl(value: string): boolean {
  const url = parsed(value);
  return (
    !!url &&
    (url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)))
  );
}

const oneWord = (value: string) => value !== "" && !/\s/.test(value);

/**
 * The required settings that are missing or malformed, and the database
 * certificate when the database URL needs a usable one: names only.
 */
export function configProblems(env: RuntimeEnv = process.env): string[] {
  const value = (name: string) => env[name]?.trim() ?? "";
  const publishableKey = value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const cronSecret = value("CRON_SECRET");
  const database = databaseProblems(value("SKILLFORGE_DATABASE_URL"), env[CA_SETTING]);
  const ok: Record<(typeof REQUIRED_SETTINGS)[number], boolean> = {
    SKILLFORGE_DATABASE_URL: !database.url,
    NEXT_PUBLIC_SUPABASE_URL: isSupabaseUrl(value("NEXT_PUBLIC_SUPABASE_URL")),
    // A secret key here would be sent to browsers.
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      oneWord(publishableKey) && !publishableKey.startsWith("sb_secret_"),
    [SECRET_KEY_ENV]: !secretKeyProblem(env),
    CRON_SECRET: oneWord(cronSecret) && cronSecret.length >= MIN_CRON_SECRET_LENGTH,
  };
  const problems: string[] = REQUIRED_SETTINGS.filter((name) => !ok[name]);
  return database.ca ? [...problems, CA_SETTING] : problems;
}

export interface ConfigCheckOptions {
  env?: RuntimeEnv;
  logger?: { warn(message: string): void };
  /** Which messages were already logged; the server shares one set per process. */
  logged?: Set<string>;
}

const globalForConfig = globalThis as unknown as { skillforgeConfigLogged?: Set<string> };

/**
 * In a production build, logs one line for each bad setting (and for an admin
 * URL that must not be there) and returns the bad names. Elsewhere, nothing.
 */
export function checkRuntimeConfig(options: ConfigCheckOptions = {}): string[] {
  const env = options.env ?? process.env;
  if (env.NODE_ENV !== "production") return [];
  const logger = options.logger ?? console;
  const logged = options.logged ?? (globalForConfig.skillforgeConfigLogged ??= new Set());
  const warnOnce = (message: string) => {
    if (logged.has(message)) return;
    logged.add(message);
    logger.warn(`[skillforge:config] ${message}`);
  };
  if (env[ADMIN_URL_SETTING]?.trim()) {
    warnOnce(
      `${ADMIN_URL_SETTING} is set in the runtime environment. It must not be there: remove it.`,
    );
  }
  const problems = configProblems(env);
  for (const name of problems) warnOnce(`${name} is missing or malformed.`);
  return problems;
}

/** Stops a request that needs the settings, so the page shows its error view. */
export function requireRuntimeConfig(options: ConfigCheckOptions = {}): void {
  if (checkRuntimeConfig(options).length > 0) {
    throw new Error("The server is not configured.");
  }
}
