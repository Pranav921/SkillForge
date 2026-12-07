import { request as httpRequest } from "node:http";
import { expect, test, type Page } from "@playwright/test";

// The Host check (src/proxy.ts) on a running server. Requests go to 127.0.0.1
// with a chosen `Host` header, as a browser sends them after DNS rebinding.
// This project's server has AI, so the generation endpoint could build an
// Adventure if a request reached it.

interface Sent {
  method?: string;
  headers: Record<string, string>;
  body?: Buffer;
}

/** Sent with `node:http`, which lets the caller choose the `Host` header. */
function send(url: URL, { method = "GET", headers, body }: Sent) {
  return new Promise<{ status: number; type: string; text: string }>((resolve, reject) => {
    const request = httpRequest(
      url,
      { method, headers: { ...headers, ...(body && { "content-length": `${body.length}` }) } },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => (text += chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode!,
            type: response.headers["content-type"] ?? "",
            text,
          }),
        );
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}

/** The signed-in browser's cookies, as a request header. */
const cookieHeader = async (page: Page) =>
  (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");

/** The headers of a same-origin request to this Host name. */
const from = (host: string) => ({ host, origin: `http://${host}` });

/** How many links to Adventures of this name the Dashboard lists. */
async function listed(page: Page, name: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Starter Trees" })).toBeVisible();
  return page
    .getByRole("region", { name: "Your Adventures" })
    .getByRole("link", { name: new RegExp(name) })
    .count();
}

const refused = {
  status: 403,
  type: expect.stringContaining("text/plain"),
  text: expect.stringContaining("Host name is not allowed"),
};

test("refuses a foreign Host for a page and allows local names and IP addresses", async ({
  baseURL,
}) => {
  const url = new URL("/", baseURL);

  expect(await send(url, { headers: { host: `evil.example:${url.port}` } })).toEqual(refused);
  for (const name of ["127.0.0.1", "localhost", "[::1]", "192.168.1.20"]) {
    const response = await send(url, { headers: { host: `${name}:${url.port}` } });
    expect(response.status, name).toBe(200);
  }
});

test("a foreign Host cannot generate an Adventure", async ({ page, baseURL }) => {
  const url = new URL("/api/adventures/generate", baseURL);
  const goal = "Host check fixture:valid-tree";
  // Signed in, so only the Host check can refuse it.
  const cookie = await cookieHeader(page);
  const post = (host: string) =>
    send(url, {
      method: "POST",
      headers: { ...from(host), cookie, "content-type": "application/json" },
      body: Buffer.from(JSON.stringify({ goal, startingDifficulty: "Beginner" })),
    });
  const before = await listed(page, goal);

  expect(await post(`evil.example:${url.port}`)).toEqual(refused);
  expect(await listed(page, goal)).toBe(before);

  // The same request under a local name does build one.
  expect((await post(url.host)).status).toBe(200);
  expect(await listed(page, goal)).toBeGreaterThan(before);
});

test("a foreign Host cannot run a server action", async ({ page, baseURL }) => {
  const url = new URL("/", baseURL);
  const title = "Python Basics";
  const before = await listed(page, title);

  // Takes the Start button's server action request without letting it run.
  let action: { headers: Record<string, string>; body: Buffer } | undefined;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    action = { headers: request.headers(), body: request.postDataBuffer()! };
    await route.abort();
  });
  await page.getByRole("button", { name: new RegExp(`^Start ${title}`) }).click();
  await expect.poll(() => action).toBeDefined();
  await page.unroute("**/*");
  // `request.headers()` leaves the cookies out.
  const cookie = await cookieHeader(page);
  const replay = (host: string) =>
    send(url, {
      method: "POST",
      headers: { ...action!.headers, ...from(host), cookie },
      body: action!.body,
    });

  expect(await replay(`evil.example:${url.port}`)).toEqual(refused);
  expect(await listed(page, title)).toBe(before);

  // The same request under a local name does start the Starter Tree.
  expect((await replay(url.host)).status).toBeLessThan(400);
  expect(await listed(page, title)).toBeGreaterThan(before);
});
