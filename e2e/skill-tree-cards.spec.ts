import { LAYOUT_NODE_HEIGHT, LAYOUT_NODE_WIDTH } from "@/domain/graph-layout";
import { completeSkills } from "./complete-skills";
import { expect, test } from "./fixtures";
import { start, startPython } from "./map-setup";
import { openMap, settledMap } from "./map-measure";

// The Forge nodes (ticket 04): size, content, states and the Recommended next marker.

test.use({ viewport: { width: 1440, height: 900 } });

test("a node is the layout's size and shows its state, Tier and XP; one is Recommended next", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const view = await settledMap(page);
  for (const node of view.nodes) {
    expect([node.layoutWidth, node.layoutHeight]).toEqual([
      LAYOUT_NODE_WIDTH,
      LAYOUT_NODE_HEIGHT,
    ]);
  }
  const skills = view.nodes.filter((n) => n.testId !== "boss-node");
  const recommended = view.nodes.filter((n) => n.recommended);
  expect(recommended).toHaveLength(1);
  expect(recommended[0].text).toContain("Recommended next");
  expect(skills.filter((n) => /Recommended next/.test(n.text))).toHaveLength(1);
  expect(skills.filter((n) => /Completed · self-reported/.test(n.text))).toHaveLength(1);
  expect(skills.filter((n) => /Completed(?! ·)/.test(n.text))).toHaveLength(2);
  expect(skills.some((n) => /Locked/.test(n.text))).toBe(true);
  expect(skills.every((n) => /T\d · \d+ XP/.test(n.text))).toBe(true);
  const boss = view.nodes.find((n) => n.testId === "boss-node")!;
  expect(boss.text).toContain("Boss Quest · Locked");
  expect(boss.text).toContain("+500 XP");
  // The title is the Boss Quest's name alone: "Boss Quest" shows once, in the state line.
  expect(boss.name).not.toMatch(/^Boss Quest/);
  expect(boss.text.match(/Boss Quest/g)).toHaveLength(1);
});

test("a node packs its title, a fixed gap and its state line, with no empty band", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const { zoom } = await settledMap(page);
  const gaps = await page.locator('[data-testid^="skill-node-"]').evaluateAll((nodes) =>
    nodes.map((node) => {
      const name = node.querySelector(".skill-node-name")!.getBoundingClientRect();
      const foot = node.querySelector(".node-foot")!.getBoundingClientRect();
      return foot.top - name.bottom;
    }),
  );
  // The gap between the title and the state line is the same 6 px for one line or two.
  for (const gap of gaps) expect(Math.abs(gap / zoom - 6)).toBeLessThanOrEqual(1);
});

test("a node's accessible name is its visible text", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const buttons = page.locator('[data-testid^="skill-node-"] button');
  await expect(buttons.first()).toBeVisible();
  const labelled = await buttons.evaluateAll(
    (all) => all.filter((b) => b.hasAttribute("aria-label")).length,
  );
  expect(labelled).toBe(0);
  const first = buttons.first();
  const text = (await first.innerText()).replace(/\s+/g, " ").trim();
  await expect(page.getByRole("button", { name: text.split(" ")[0] }).first()).toBeVisible();
});

test("the Boss Quest node carries Recommended next when it is the next step", async ({ page }) => {
  const { url, id } = await start(page, "Python Basics");
  await completeSkills(
    id,
    Array.from({ length: 10 }, (_, i) => [i, "verified"] as [number, "verified"]),
  );
  await openMap(page, url);
  const view = await settledMap(page);
  const recommended = view.nodes.filter((n) => n.recommended);
  expect(recommended.map((n) => n.testId)).toEqual(["boss-node"]);
  expect(recommended[0].text).toContain("Boss Quest · Recommended next");
});
