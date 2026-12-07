import { expect, test } from "./fixtures";

// The read-only example Adventure, signed out.
test.use({ storageState: { cookies: [], origins: [] } });

test("the example Skill Tree and its Skills can be read, not played", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && !r.url().includes("/__nextjs")) writes.push(r.url());
  });
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1, name: "Python Basics" })).toBeVisible();
  await expect(page.getByText("Read-only example.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to play" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
  await expect(page.getByRole("heading", { name: "Available" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Locked" })).toBeVisible();

  await page.getByRole("button", { name: "Graph view" }).click();
  const graph = page.getByTestId("skill-graph");
  // A Locked Skill opens too, to be read.
  await expect(
    graph.getByRole("link", { name: /^Variables and Basic Types, Locked/ }),
  ).toHaveAttribute("href", "/demo/skills/variables-types");

  await page.getByRole("button", { name: "List view" }).click();
  await page.getByRole("link", { name: "Running Python" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Running Python" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  const main = page.getByRole("main").filter({ visible: true });
  await expect(main.locator(".question-card")).toHaveCount(5);
  await expect(main.locator("form, input, textarea")).toHaveCount(0);
  await expect(main.getByRole("button", { name: /submit|mark as done/i })).toHaveCount(0);

  await page.goto("/demo/skills/loops");
  await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
  await expect(page.getByTestId("quest-task")).toBeVisible();
  await expect(page.getByRole("main").locator("form, input, textarea")).toHaveCount(0);
  expect(writes).toEqual([]);
});
