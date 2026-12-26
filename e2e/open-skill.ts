import { expect, type Page } from "@playwright/test";

/** Switches a Skill Tree page to the List (it opens on the Map on a desktop). */
export async function showList(page: Page) {
  const list = page
    .getByRole("group", { name: "Skill Tree view" })
    .getByRole("button", { name: "List", exact: true });
  await expect(list).toBeVisible();
  if ((await list.getAttribute("aria-pressed")) !== "true") await list.click();
  await expect(page.locator(".tree-list")).toBeVisible();
}

/** A List row by its Skill's title. */
export function listRow(page: Page, name: string | RegExp, options?: { exact?: boolean }) {
  return page
    .locator(".list-row")
    .filter({ has: page.locator(".list-row-title").getByText(name, { exact: options?.exact }) });
}

/** The inspector's one action: a link to the Skill page (or Boss Quest). */
export function inspectorAction(page: Page) {
  return page.getByTestId("inspector").locator("a.inspector-action");
}

/** Selects a Skill from the List: the inspector opens with its details. */
export async function selectFromList(
  page: Page,
  name: string | RegExp,
  options?: { exact?: boolean },
) {
  await showList(page);
  await listRow(page, name, options).click();
  await expect(page.getByTestId("inspector")).toBeVisible();
}

/** Opens a Skill from its Skill Tree page: selects it in the List, then follows its action. */
export async function openSkill(page: Page, name: string | RegExp, options?: { exact?: boolean }) {
  await selectFromList(page, name, options);
  await inspectorAction(page).click();
}

/** Opens the first Available Skill from the Skill Tree page's List. */
export async function openAvailableSkill(page: Page) {
  await showList(page);
  await page.locator(".list-row-available").first().click();
  await inspectorAction(page).click();
}
