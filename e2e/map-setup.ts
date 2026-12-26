import type { Page } from "@playwright/test";
import { completeSkills } from "./complete-skills";
import { startStarterTree } from "./start-starter-tree";

/** Starts a Starter Tree and returns its Skill Tree URL and the Adventure's id. */
export async function start(page: Page, title: string) {
  await page.goto("/");
  const url = await startStarterTree(page, title);
  return { url, id: new URL(url).pathname.split("/").pop()! };
}

/** Python Basics with its first three Skills Completed (one of them self-reported). */
export async function startPython(page: Page) {
  const adventure = await start(page, "Python Basics");
  await completeSkills(adventure.id, [
    [0, "verified"],
    [1, "self_reported"],
    [2, "verified"],
  ]);
  return adventure;
}

export const centre = (r: { left: number; right: number; top: number; bottom: number }) => ({
  x: (r.left + r.right) / 2,
  y: (r.top + r.bottom) / 2,
});
