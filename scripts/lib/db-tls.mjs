// The one TLS rule for PostgreSQL connections, shared by the app and the npm
// scripts. Pure: it reads the URL and nothing else, and connects to nothing.
//
// postgres.js uses TLS only when told to, so a host other than loopback gets
// `ssl: "require"` (encrypted; the server certificate is not verified) unless
// the URL already asks for TLS.

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const ENCRYPTED_MODES = new Set(["require", "verify-ca", "verify-full"]);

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

/**
 * The TLS options to give `postgres(url, …)`, or null when the URL asks for a
 * connection that may be unencrypted (`sslmode=disable`, `allow`, `prefer` or
 * any other value) to a host that is not loopback: do not connect then.
 *
 * @param {string} url
 * @returns {{ ssl?: "require" } | null}
 */
export function databaseTls(url) {
  let parsed;
  try {
    parsed = parse(url);
  } catch {
    // postgres.js will reject it too; never as an unencrypted connection.
    return { ssl: "require" };
  }
  if (parsed.hosts.every((host) => LOOPBACK_HOSTS.has(host))) return {};
  // postgres.js takes the last of a repeated parameter.
  const last = (name) => parsed.searchParams.getAll(name).at(-1);
  const mode = last("sslmode");
  if (mode) return ENCRYPTED_MODES.has(mode) ? {} : null;
  // postgres.js turns this into `verify-full`.
  if (last("sslrootcert") === "system") return {};
  // `ssl=verify-…` is stronger than the default, so it is not replaced.
  return last("ssl")?.startsWith("verify-") ? {} : { ssl: "require" };
}

/**
 * The fixed refusal message: it names the setting, never its value.
 *
 * @param {string} setting
 */
export function insecureUrlMessage(setting) {
  return `${setting} must use TLS for a host that is not loopback: end it with ?sslmode=require.`;
}
