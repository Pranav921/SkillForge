import net from "node:net";

// Shared test setup: any outbound request to a non-local host fails, so no
// automated test can reach a real AI provider (or anything else).

export class NetworkBlockedError extends Error {
  constructor(host: string) {
    super(
      `Blocked outbound network request to "${host}". Tests may only reach localhost.`,
    );
    this.name = "NetworkBlockedError";
  }
}

export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h === "::" ||
    /^127(\.\d{1,3}){3}$/.test(h) ||
    h === "::ffff:127.0.0.1"
  );
}

/** The host a `Socket.connect(...)` call would reach; undefined for local pipes and sockets. */
function connectHost(args: unknown[]): string | undefined {
  let first = args[0];
  if (Array.isArray(first)) first = first[0];
  if (typeof first === "object" && first !== null) {
    const o = first as { path?: string; host?: string };
    if (o.path !== undefined) return undefined;
    return o.host ?? "localhost";
  }
  if (typeof first === "number" || (typeof first === "string" && /^\d+$/.test(first))) {
    return typeof args[1] === "string" ? args[1] : "localhost";
  }
  return undefined;
}

let installed = false;

export function installNetworkGuard(): void {
  if (installed) return;
  installed = true;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    let url: URL | undefined;
    try {
      url = new URL(raw);
    } catch {
      url = undefined;
    }
    if (
      url &&
      /^(https?|wss?):$/.test(url.protocol) &&
      !isLocalHost(url.hostname)
    ) {
      throw new NetworkBlockedError(url.hostname);
    }
    return originalFetch(input, init);
  };

  // http, https and Node's built-in fetch all open sockets through here.
  const originalConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const host = connectHost(args);
    if (host !== undefined && !isLocalHost(host)) {
      throw new NetworkBlockedError(host);
    }
    return (originalConnect as (...a: unknown[]) => net.Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;
}
