// Route handlers do not get the origin check Next.js gives server actions, so
// the AI generation endpoints call this guard first. It runs before anything
// reads the body or touches the AI runtime, the daily cap or the database.
//
// - 403: the `Origin` header must be present and match the app's own origin.
// - 415: the content type must be `application/json`. A cross-site page cannot
//   send that without a CORS preflight, which the browser blocks.
// - 413: the body may not exceed `maxBytes`; it is measured before parsing.

/** Far above any valid generation request body. */
export const MAX_REQUEST_BYTES = 16 * 1024;

export type GuardResult = { ok: true; body: unknown } | { ok: false; response: Response };

function reject(code: string, message: string, status: number): GuardResult {
  return { ok: false, response: Response.json({ error: { code, message } }, { status }) };
}

function ownOrigin(request: Request): string {
  const url = new URL(request.url);
  // Browsers set Host and Origin themselves, so a page cannot forge either.
  return `${url.protocol}//${request.headers.get("host") ?? url.host}`;
}

function isJson(contentType: string | null): boolean {
  return contentType?.split(";")[0].trim().toLowerCase() === "application/json";
}

/** Reads at most `maxBytes` of the body; `undefined` when it is larger. */
async function readLimited(request: Request, maxBytes: number): Promise<string | undefined> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) return undefined;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** True when the `Origin` header is present and is the app's own. */
export function isSameOrigin(request: Request): boolean {
  return request.headers.get("origin") === ownOrigin(request);
}

/** The answer to a form post: load another page with a GET. */
export function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}

/** The same checks for a browser's own (urlencoded) form post. */
export async function guardFormRequest(
  request: Request,
): Promise<{ ok: true; form: URLSearchParams } | { ok: false; response: Response }> {
  if (!isSameOrigin(request)) {
    return { ok: false, response: new Response("Forbidden", { status: 403 }) };
  }
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/x-www-form-urlencoded") {
    return { ok: false, response: new Response("Unsupported media type", { status: 415 }) };
  }
  const text = await readLimited(request, MAX_REQUEST_BYTES);
  if (text === undefined) {
    return { ok: false, response: new Response("Too large", { status: 413 }) };
  }
  return { ok: true, form: new URLSearchParams(text) };
}

export async function guardJsonRequest(
  request: Request,
  maxBytes: number = MAX_REQUEST_BYTES,
): Promise<GuardResult> {
  if (!isSameOrigin(request)) {
    return reject("forbidden", "Cross-origin requests are not allowed.", 403);
  }
  if (!isJson(request.headers.get("content-type"))) {
    return reject("unsupported_media_type", "The request must be application/json.", 415);
  }
  const text = await readLimited(request, maxBytes);
  if (text === undefined) return reject("invalid_input", "The request is too large.", 413);
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return reject("invalid_input", "The request must be JSON.", 400);
  }
}
