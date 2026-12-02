import { type Page } from "@playwright/test";
import { deleteAdventures } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { startStarterTree } from "./start-starter-tree";
import { chessBasics } from "@/domain/content/chess-starter-tree";
import { guitarBasics } from "@/domain/content/guitar-starter-tree";
import { pythonBasics } from "@/domain/content/python-starter-tree";
import type { Question, StarterTreeFile } from "@/domain/content/schemas";

const TREES: { title: string; tree: StarterTreeFile }[] = [
  { title: "Python Basics", tree: pythonBasics },
  { title: "Chess Basics", tree: chessBasics },
  { title: "Guitar Basics", tree: guitarBasics },
];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Blocks and records every request to a non-local host. */
async function blockExternal(page: Page): Promise<string[]> {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      url.protocol === "http:" || url.protocol === "https:"
        ? !LOCAL_HOSTS.has(url.hostname)
        : false
    ) {
      external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  return external;
}

async function answer(page: Page, questions: readonly Question[]) {
  for (const q of questions) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: q.text, exact: true })
      .getByRole("radio", { name: correct.text, exact: true })
      .check();
  }
}

/** Opens the first Available Skill and completes it, whatever its Quest type. */
async function playNextSkill(page: Page, tree: StarterTreeFile, treeUrl: string) {
  await page.goto(treeUrl);
  await page.locator("li", { hasText: "Available" }).getByRole("link").first().click();
  await page.waitForURL(/\/skills\//);
  const name = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  const outline = tree.outline.skills.find((s) => s.name === name)!;
  if (outline.questType === "practical") {
    await expect(page.getByRole("heading", { name: "Practical Quest" })).toBeVisible();
    await page.getByRole("button", { name: "Mark as done" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByTestId("completion-record")).toContainText("Self-reported");
  } else {
    const quest = tree.skills[outline.id].quest;
    if (quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
    await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
    await answer(page, quest.questions);
    await page.getByRole("button", { name: "Submit Attempt" }).click();
    await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  }
}

async function startTree(page: Page, title: string) {
  await page.goto("/");
  return startStarterTree(page, title);
}

test("starts each Starter Tree and completes its first Skill with no external request", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const external = await blockExternal(page);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/");
  for (const { title } of TREES) {
    await expect(page.getByRole("button", { name: `Start ${title}` })).toBeVisible();
  }

  for (const { title, tree } of TREES) {
    const treeUrl = await startTree(page, title);
    await playNextSkill(page, tree, treeUrl);
  }

  expect(external).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("a second copy is numbered, dated and named by Rename and Delete", async ({ page }) => {
  const { title } = TREES[2];
  await deleteAdventures();
  await startTree(page, title);
  await page.goto("/");
  await startStarterTree(page, title, () =>
    page.getByRole("button", { name: `Start ${title} again` }).click(),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: `${title} (2)`, exact: true }),
  ).toBeVisible();

  await page.goto("/");
  const cards = page.getByRole("region", { name: "Your Adventures" }).locator("li");
  await expect(cards.locator("a.text-lg")).toHaveText([`${title} (2)`, title]);
  // The browser's own date, once the page has hydrated.
  const today = await page.evaluate(() =>
    new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  );
  await expect(cards.getByText(`Started ${today}`, { exact: true })).toHaveCount(2);

  const heightOf = async (card: number) => (await cards.nth(card).boundingBox())!.height;
  const neighbour = await heightOf(1);
  await page.getByRole("button", { name: `Rename ${title} (2)` }).click();
  const form = page.getByRole("form", { name: `Rename ${title} (2)` });
  await expect(form.getByLabel("Adventure name")).toHaveValue(`${title} (2)`);
  // The renaming card grows; the one beside it does not.
  expect(await heightOf(0)).toBeGreaterThan(neighbour);
  expect(await heightOf(1)).toBe(neighbour);
  await form.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: `Delete ${title} (2)` }).click();
  const dialog = page.getByRole("alertdialog", { name: `Delete ${title} (2)?` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

test("two quick clicks on Start create one Adventure", async ({ page }) => {
  const { title } = TREES[1];
  await page.goto("/");
  // Matches "Start …" and "Start … again".
  const start = page.getByRole("button", { name: new RegExp(`^Start ${title}`) });
  // Only a hydrated page can show the pending state.
  await expect
    .poll(() => start.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))))
    .toBe(true);
  const adventures = page
    .getByRole("region", { name: "Your Adventures" })
    .getByRole("link", { name: /^Continue / });
  const before = await adventures.count();

  // The request is held, so the pending state can be seen.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await startStarterTree(page, title, async () => {
    await start.dblclick();
    await expect(page.getByRole("button", { name: "Starting the Adventure…" })).toBeDisabled();
    release();
  });

  await page.goto("/");
  await expect(adventures).toHaveCount(before + 1);
});

test("plays a Starter Tree to Conquered with no external request", async ({ page }) => {
  test.setTimeout(300_000);
  const external = await blockExternal(page);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const { title, tree } = TREES[0];

  const treeUrl = await startTree(page, title);
  const adventureHref = new URL(treeUrl).pathname;
  for (let played = 0; played < tree.outline.skills.length; played++) {
    await playNextSkill(page, tree, treeUrl);
  }

  await page.goto(treeUrl);
  await page.getByRole("link", { name: "Play the Boss Quest" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Boss Quest/ })).toBeVisible();
  await answer(page, tree.bossQuest.questions);
  await page.getByRole("button", { name: "Submit Attempt" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();
  await page.getByRole("button", { name: "Mark as done" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("celebration")).toContainText("Adventure Conquered!");

  await page.goto("/");
  const row = page
    .getByRole("region", { name: "Your Adventures" })
    .locator("li")
    .filter({ has: page.locator(`a[href="${adventureHref}"]`) });
  await expect(row.getByTestId("conquered-badge")).toBeVisible();
  // A Conquered Adventure can still be opened, and says it is Conquered.
  await expect(row.getByRole("link", { name: /^Review the Skill Tree/ })).toHaveAttribute(
    "href",
    adventureHref,
  );
  await expect(row).toContainText("You conquered this Adventure.");

  // Its Starter Tree card says the Learner has it, and offers a review of it.
  const card = page.locator("li.card").filter({
    has: page.getByRole("heading", { level: 3, name: title, exact: true }),
  });
  await expect(card).toContainText("You already have this");
  await expect(card.getByRole("link", { name: /^Review the Skill Tree/ })).toHaveAttribute(
    "href",
    adventureHref,
  );
  await expect(card.getByRole("button", { name: `Start ${title}` })).toBeEnabled();

  expect(external).toEqual([]);
  expect(pageErrors).toEqual([]);
});
