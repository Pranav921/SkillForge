// The one TLS rule for PostgreSQL connections, shared by the app and the npm
// scripts. Pure: it reads its arguments and nothing else (no environment, file
// or connection).
//
// A host other than loopback is reached only over TLS that verifies the
// server: its certificate chain and host name, against the CA the caller
// supplies, or against the system's CAs when the URL already asks for that.
import { X509Certificate } from "node:crypto";

/** The setting callers read the CA certificate (PEM) from. */
export const CA_SETTING = "SKILLFORGE_DATABASE_CA_CERT";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const ENCRYPTED_MODES = new Set(["require", "verify-ca", "verify-full"]);
const VERIFYING_MODES = new Set(["verify-ca", "verify-full"]);

/** Hosts and query of a URL, read the way postgres.js 3.4 reads them. */
function parse(url) {
  const authority = url.slice(url.indexOf("://") + 3).split(/[?/]/)[0];
  const host = decodeURIComponent(authority.slice(authority.indexOf("@") + 1));
  const { hostname, searchParams } = new URL(url.replace(host, host.split(",")[0]));
  // With one host, postgres.js connects to the URL's hostname, which starts
  // after the last `@`; only a comma list is read from after the first one.
  const hosts = (host.includes(",") ? host.split(",") : [hostname]).map((h) =>
    (h.startsWith("[") ? h.slice(1, h.indexOf("]")) : h.split(":")[0]).toLowerCase(),
  );
  return { hosts, searchParams };
}

/** The parsed URL, or null when it cannot be read (then it counts as hosted). */
function tryParse(url) {
  try {
    return parse(url);
  } catch {
    return null;
  }
}

const isLoopback = (parsed) => !!parsed && parsed.hosts.every((h) => LOOPBACK_HOSTS.has(h));

/** Whether the TLS rule applies to this URL: any host that is not loopback. */
export function isHostedUrl(url) {
  return !isLoopback(tryParse(url));
}

/** Whether the first certificate of the PEM text is a CA's. */
function isCaCertificate(pem) {
  try {
    return new X509Certificate(pem).ca;
  } catch {
    return false;
  }
}

/**
 * The TLS options to give `postgres(url, …)`, or why not to connect at all:
 * `refused: "url"` when the URL may connect unencrypted (`sslmode=disable`,
 * `allow`, `prefer` or any other value), `refused: "ca"` when the server could
 * not be verified (no certificate, or one that is not a CA's).
 *
 * @param {string} url
 * @param {string | undefined} caCert The value of `SKILLFORGE_DATABASE_CA_CERT`.
 * @returns {{ ssl?: { ca: string, rejectUnauthorized: true }, refused?: undefined }
 *   | { refused: "url" | "ca", ssl?: undefined }}
 */
export function databaseTls(url, caCert) {
  const parsed = tryParse(url);
  if (isLoopback(parsed)) return {};
  // postgres.js takes the last of a repeated parameter.
  const last = (name) => parsed?.searchParams.getAll(name).at(-1);
  const mode = last("sslmode");
  if (mode && !ENCRYPTED_MODES.has(mode)) return { refused: "url" };
  // Hosting UIs that cannot hold several lines give literal `\n`s.
  const ca = (caCert ?? "").replaceAll("\\n", "\n").trim();
  if (ca) {
    return isCaCertificate(ca) ? { ssl: { ca, rejectUnauthorized: true } } : { refused: "ca" };
  }
  // What postgres.js would use: `sslrootcert=system` means `verify-full`, and
  // `sslmode` replaces `ssl`.
  const asked = last("sslrootcert") === "system" ? "verify-full" : mode || last("ssl");
  return VERIFYING_MODES.has(asked) ? {} : { refused: "ca" };
}

/**
 * The fixed refusal message: it names the setting at fault, never a value.
 *
 * @param {"url" | "ca"} refused
 * @param {string} urlSetting The setting the URL came from.
 */
export function refusalMessage(refused, urlSetting) {
  return refused === "ca"
    ? `${CA_SETTING} is missing or is not a CA certificate: a database host that is not loopback needs the PEM certificate of the CA that signed its server certificate. Supabase offers it under Database Settings, SSL Configuration.`
    : `${urlSetting} must use TLS for a host that is not loopback: end it with ?sslmode=require.`;
}
