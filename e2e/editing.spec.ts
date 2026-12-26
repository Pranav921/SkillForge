import { type Locator, type Page } from "@playwright/test";
import { plainText } from "./quiz-text";
import { deleteAdventure } from "./delete-adventures";
import { expect, test } from "./fixtures";
import { listRow, openSkill, showList } from "./open-skill";
import { startStarterTree } from "./start-starter-tree";
import { sampleGitBasics } from "@/domain/content/sample-starter-tree";

const TREE_TITLE = "Sample: Git Basics";
const SKILL = "Repository Basics";
const KNOWLEDGE = sampleGitBasics.skills["repo-basics"];
if (KNOWLEDGE.quest.type !== "knowledge") throw new Error("Expected a Knowledge Quest.");
const QUESTIONS = KNOWLEDGE.quest.questions;

async function headerXp(page: Page): Promise<number> {
  const text = await page.getByTestId("header-xp").innerText();
  return Number.parseInt(text, 10);
}

/** Opens a row's "More actions" menu, where Rename and Delete are. */
async function openMenu(row: Locator) {
  await row.getByRole("button", { name: /^More actions for / }).click();
}

test("a name another Adventure has is refused; its own is allowed", async ({ page }) => {
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const firstPath = new URL(page.url()).pathname;
  const firstName = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  await page.goto("/");
  // The first one exists now, so the Start button reads "… again".
  await startStarterTree(page, TREE_TITLE);
  const secondPath = new URL(page.url()).pathname;
  const secondName = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  try {
    await page.goto("/");
    const card = page
      .getByRole("region", { name: "Your Adventures" })
      .locator("li")
      .filter({ has: page.locator(`a[href="${secondPath}"]`) });
    await openMenu(card);
    await card.getByRole("button", { name: /^Rename / }).click();
    const nameField = card.getByLabel("Adventure name");
    await nameField.fill(`  ${firstName.toUpperCase()}  `);
    await card.getByRole("button", { name: "Save name" }).click();
    const message = "Another Adventure already has this name.";
    await expect(card.getByRole("alert")).toHaveText(message);
    await expect(nameField).toHaveAttribute("aria-invalid", "true");
    await expect(nameField).toHaveAccessibleDescription(message);

    await nameField.fill(secondName.toUpperCase());
    await card.getByRole("button", { name: "Save name" }).click();
    await expect(
      card.getByRole("link", { name: secondName.toUpperCase(), exact: true }),
    ).toBeVisible();
    await expect(nameField).toHaveCount(0);
  } finally {
    await deleteAdventure(firstPath.split("/").pop()!);
    await deleteAdventure(secondPath.split("/").pop()!);
  }
});

test("rename an Adventure, edit a Skill, cancel then confirm a deletion", async ({ page }) => {
  // A long journey: slower machines need more than the default.
  test.setTimeout(120_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // A new Adventure with one Skill passed, so it has XP to lose.
  await page.goto("/");
  await startStarterTree(page, TREE_TITLE);
  const adventureHref = new URL(page.url()).pathname;
  await openSkill(page, SKILL);
  await expect(page.getByRole("heading", { name: "Knowledge Quest" })).toBeVisible();
  for (const q of QUESTIONS) {
    const correct = q.options.find((o) => o.correct)!;
    await page
      .getByRole("group", { name: plainText(q.text), exact: true })
      .getByRole("radio", { name: plainText(correct.text), exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("heading", { name: "Quest passed" })).toBeVisible();

  // Edit the Skill's name and description; nothing else has a control.
  // The Tier explanation is a button; no form control edits the Tier.
  for (const role of ["textbox", "spinbutton", "combobox", "radio", "checkbox"] as const) {
    await expect(page.getByRole(role, { name: "Tier" })).toHaveCount(0);
  }
  const editButton = page.getByRole("button", { name: "Edit Skill" });
  // Opening focuses the name; Escape and Cancel close and give focus back.
  await editButton.click();
  await expect(page.getByLabel("Skill name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Skill name")).toHaveCount(0);
  await expect(editButton).toBeFocused();
  await editButton.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(editButton).toBeFocused();
  await editButton.click();
  const newSkillName = `Repo Basics ${Date.now()}`;
  await page.getByLabel("Skill name").fill(newSkillName);
  await page.getByLabel("Skill description").fill("My own description.");
  await expect(page.getByRole("button", { name: "Save Skill" })).toHaveClass(/\bbtn-primary\b/);
  await page.getByRole("button", { name: "Save Skill" }).click();
  await expect(page.getByRole("heading", { level: 1, name: newSkillName })).toBeVisible();
  await expect(page.getByTestId("skill-description")).toHaveText("My own description.");
  await expect(editButton).toBeFocused();
  await page.goto(adventureHref);
  await showList(page);
  await expect(listRow(page, newSkillName)).toBeVisible();

  // An invalid edit is rejected by the server and shown; the name is unchanged.
  await openSkill(page, newSkillName);
  await page.getByRole("button", { name: "Edit Skill" }).click();
  await page.getByLabel("Skill name").fill("   ");
  await page.getByRole("button", { name: "Save Skill" }).click();
  await expect(page.getByLabel("Skill name")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { level: 1, name: newSkillName })).toBeVisible();

  // Rename the Adventure on the Dashboard.
  await page.goto("/");
  // Scoped to the Adventures: a Starter Tree card can link to the same one.
  const card = () =>
    page
      .getByRole("region", { name: "Your Adventures" })
      .locator("li")
      .filter({ has: page.locator(`a[href="${adventureHref}"]`) });
  await expect(card()).toContainText("Last played");

  // Rename and Delete sit in the row's menu: closed, they are not reachable.
  await expect(card().getByRole("button", { name: /^Rename / })).toHaveCount(0);
  const more = card().getByRole("button", { name: /^More actions for / });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(card().getByRole("button", { name: /^Delete / })).toBeVisible();
  // Escape closes the menu and keeps focus on its button.
  await page.keyboard.press("Escape");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(more).toBeFocused();

  // An empty or blank name is refused in plain words, next to the field.
  await openMenu(card());
  await card().getByRole("button", { name: /^Rename / }).click();
  const nameField = card().getByLabel("Adventure name");
  await expect(nameField).toBeFocused();
  for (const blank of ["", "   "]) {
    await nameField.fill(blank);
    await card().getByRole("button", { name: "Save name" }).click();
    await expect(card().getByRole("alert")).toHaveText("Enter a name.");
    await expect(nameField).toHaveAttribute("aria-invalid", "true");
    await expect(nameField).toHaveAccessibleDescription("Enter a name.");
  }
  await expect(page.getByRole("main")).not.toContainText("Too small");
  // A longer pasted name is kept whole and refused, never cut to fit.
  const longName = "n".repeat(81);
  await nameField.fill("");
  await nameField.focus();
  await page.keyboard.insertText(longName);
  await expect(nameField).toHaveValue(longName);
  await card().getByRole("button", { name: "Save name" }).click();
  await expect(card().getByRole("alert")).toHaveText("Use a name of 80 characters or fewer.");
  await expect(nameField).toHaveValue(longName);
  await card().getByRole("button", { name: "Cancel" }).click();
  await expect(card().getByRole("button", { name: /^More actions for / })).toBeFocused();
  // Escape cancels too, and drops what was typed.
  await openMenu(card());
  await card().getByRole("button", { name: /^Rename / }).click();
  await expect(nameField).toBeFocused();
  await nameField.fill("Not kept");
  await page.keyboard.press("Escape");
  await expect(nameField).toHaveCount(0);
  await expect(card().getByRole("button", { name: /^More actions for / })).toBeFocused();
  await expect(card()).not.toContainText("Not kept");
  const newName = `My Git Journey ${Date.now()}`;
  await openMenu(card());
  await card().getByRole("button", { name: /^Rename / }).click();
  await expect(nameField).toBeFocused();
  await nameField.fill(newName);
  await card().getByRole("button", { name: "Save name" }).click();
  await expect(card().getByRole("link", { name: newName, exact: true })).toBeVisible();
  await expect(
    card().getByRole("button", { name: `More actions for ${newName}` }),
  ).toBeFocused();
  await page.reload();
  await expect(card().getByRole("link", { name: newName, exact: true })).toBeVisible();

  // Cancelling a deletion deletes nothing.
  const xpBefore = await headerXp(page);
  expect(xpBefore).toBeGreaterThan(0);
  await openMenu(card());
  await card().getByRole("button", { name: `Delete ${newName}` }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("XP from your total");
  const lost = Number.parseInt(
    (await dialog.innerText()).match(/remove (\d+) XP/)![1],
    10,
  );
  expect(lost).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(card()).toHaveCount(1);
  expect(await headerXp(page)).toBe(xpBefore);
  // Focus is back on the row's menu button.
  await expect(
    card().getByRole("button", { name: `More actions for ${newName}` }),
  ).toBeFocused();

  // Confirming deletes it and the header XP drops by the stated amount.
  await openMenu(card());
  await card().getByRole("button", { name: `Delete ${newName}` }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete Adventure" })
    .click();
  await expect(card()).toHaveCount(0);
  // A short status says so, and focus lands on the list's heading.
  await expect(
    page.getByRole("status").filter({ hasText: `${newName} was deleted.` }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your Adventures" })).toBeFocused();
  await expect.poll(() => headerXp(page)).toBe(xpBefore - lost);
  await page.goto(adventureHref);
  await expect(page.getByRole("heading", { level: 1, name: TREE_TITLE })).toHaveCount(0);

  expect(pageErrors).toEqual([]);
});
