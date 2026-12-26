import { expect, test } from "./fixtures";
import { completeSkills } from "./complete-skills";
import { start, startPython } from "./map-setup";
import { openMap } from "./map-measure";

// Following the connections (ticket 04): stronger border and lines, no glow.

test.use({ viewport: { width: 1440, height: 900 } });

test("hovering a node highlights its connections without a glow", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const node = page.locator(".skill-node-recommended");
  await node.hover();
  // A line that comes straight down has no width, so it is attached rather than "visible".
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
  expect(await page.locator("[data-related]").count()).toBeGreaterThan(0);
  await expect(node).toHaveCSS("box-shadow", "none");
  // Every line is 2 px on the screen at any zoom, so it keeps 3:1.
  const path = page.locator(".edge-highlight .react-flow__edge-path").first();
  await expect(path).toHaveCSS("stroke-width", "2px");
  await expect(path).toHaveCSS("vector-effect", "non-scaling-stroke");
});

test("highlighted lines are --text, even from a Completed Skill; the hovered node takes the emphasis and its neighbours keep their state border", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  // Hover a Completed Skill with a line to a Skill that is not Completed.
  const completed = page.locator(".skill-node-completed").first();
  await completed.hover();
  const lit = page.locator(".edge-lit.edge-highlight .react-flow__edge-path");
  await expect(lit.first()).toBeAttached();
  const text = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--text)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  for (const path of await page.locator(".edge-highlight .react-flow__edge-path").all()) {
    await expect(path).toHaveCSS("stroke", text);
  }
  // The hovered node itself has the emphasis: a --text border.
  await expect(completed).toHaveCSS("border-top-color", text);
  // Its neighbours keep their state border: Locked and Completed may step up to --muted,
  // and an ember (Available, Recommended next) border stays ember. No ring either way.
  const colours = await page.evaluate(() => {
    const read = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    return { accent: read("--accent"), muted: read("--muted") };
  });
  const related = await page.locator("[data-related]").all();
  expect(related.length).toBeGreaterThan(0);
  for (const node of related) {
    const className = (await node.getAttribute("class")) ?? "";
    await expect(node).toHaveCSS("outline-style", "none");
    if (/skill-node-(available|recommended)|boss-node-available/.test(className)) {
      await expect(node).toHaveCSS("border-top-color", colours.accent);
    } else {
      await expect(node).toHaveCSS("border-top-color", colours.muted);
    }
  }
});

test("hovering a Locked node leaves its Prerequisite's ember border, and keyboard focus marks the node itself", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const colours = await page.evaluate(() => {
    const read = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    return { accent: read("--accent"), text: read("--text") };
  });
  // Hover a Locked Skill that follows the Recommended next one: the Prerequisite is its
  // neighbour and keeps its ember border; the hovered node takes the emphasis.
  const next = page.locator(".skill-node-recommended");
  let hovered = false;
  for (const locked of await page.locator(".skill-node-locked").all()) {
    await locked.hover();
    const neighbour = await expect(next)
      .toHaveAttribute("data-related", "true", { timeout: 1500 })
      .then(
        () => true,
        () => false,
      );
    if (!neighbour) continue;
    await expect(locked).toHaveCSS("border-top-color", colours.text);
    await expect(next).toHaveCSS("border-top-color", colours.accent);
    hovered = true;
    break;
  }
  expect(hovered, "a Locked Skill that needs the Recommended next one").toBe(true);
  await page.mouse.move(1, 1);

  // From the keyboard, the focused node takes the emphasis and no neighbour loses its border.
  await next.getByRole("button").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const focused = page.locator("[data-highlighted]");
  await expect(focused).toHaveCount(1);
  await expect(focused).toHaveCSS("border-top-color", colours.text);
  for (const node of await page.locator("[data-related]").all()) {
    const className = (await node.getAttribute("class")) ?? "";
    if (/skill-node-(available|recommended)|boss-node-available/.test(className)) {
      await expect(node).toHaveCSS("border-top-color", colours.accent);
    }
  }
});

test("lines not connected to the highlighted node step down to --line", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  await page.locator(".skill-node-recommended").hover();
  const connected = page.locator(".edge-highlight .react-flow__edge-path").first();
  const unconnected = page.locator(".edge-faded .react-flow__edge-path").first();
  await expect(connected).toBeAttached();
  await expect(unconnected).toBeAttached();
  const colours = await page.evaluate(() => {
    const read = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    return { text: read("--text"), line: read("--line") };
  });
  await expect(connected).toHaveCSS("stroke", colours.text);
  await expect(unconnected).toHaveCSS("stroke", colours.line);
});

test("hovering the Boss Quest, which has no lines, fades no line", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  await page.getByTestId("boss-node").hover();
  await expect(page.getByTestId("boss-node")).toHaveAttribute("data-highlighted", "true");
  await expect(page.locator(".edge-faded")).toHaveCount(0);
  await expect(page.locator(".edge-highlight")).toHaveCount(0);
});

test("keyboard focus highlights a node's connections too", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  await page.locator(".skill-node-recommended button").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
});

test("the highlight follows the pointer and falls back to the focused node", async ({ page }) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  /** The highlighted lines' names ("A to B"), sorted. */
  const highlightedLines = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="skill-graph"] .edge-highlight[aria-label]')]
        .map((el) => el.getAttribute("aria-label")!)
        .sort(),
    );
  const touches = (lines: string[], name: string) =>
    lines.length > 0 && lines.every((l) => l.split(" to ").includes(name));

  const focused = page.locator(".skill-node-recommended");
  const focusedName = (await focused.locator(".skill-node-name").innerText()).trim();
  await focused.locator("button").focus();
  await expect.poll(async () => touches(await highlightedLines(), focusedName)).toBe(true);
  const focusedLines = await highlightedLines();

  // A Completed Skill that is not the focused node's neighbour has other lines.
  const others = page.locator(".skill-node-completed");
  let otherName = "";
  for (const node of await others.all()) {
    const name = (await node.locator(".skill-node-name").innerText()).trim();
    if (!focusedLines.some((l) => l.split(" to ").includes(name))) {
      otherName = name;
      await node.hover();
      break;
    }
  }
  expect(otherName, "a Completed Skill away from the focused node").not.toBe("");
  await expect.poll(async () => touches(await highlightedLines(), otherName)).toBe(true);

  await page.mouse.move(1, 1);
  await expect.poll(highlightedLines).toEqual(focusedLines);
});

test("a line is --edge-done only between two Completed Skills; every other line is --line-strong", async ({
  page,
}) => {
  const adventure = await start(page, "Guitar Basics");
  await completeSkills(adventure.id, [
    [0, "verified"],
    [1, "verified"],
  ]);
  await openMap(page, adventure.url);
  const result = await page.evaluate(() => {
    const read = (name: string) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    const graph = document.querySelector('[data-testid="skill-graph"]')!;
    const completed = new Set(
      [...graph.querySelectorAll(".skill-node-completed .skill-node-name")].map((n) =>
        n.textContent!.trim(),
      ),
    );
    const lines = [...graph.querySelectorAll(".react-flow__edge[aria-label]")].map((el) => {
      // Names can hold " to " ("Tuning to Standard Tuning"), so match whole names.
      const label = el.getAttribute("aria-label")!;
      const from = [...completed].some((n) => label.startsWith(`${n} to `));
      const to = [...completed].some((n) => label.endsWith(` to ${n}`));
      return {
        both: from && to,
        fromCompleted: from,
        stroke: getComputedStyle(el.querySelector(".react-flow__edge-path")!).stroke,
      };
    });
    return { done: read("--edge-done"), strong: read("--line-strong"), lines };
  });
  const between = result.lines.filter((l) => l.both);
  const toOthers = result.lines.filter((l) => l.fromCompleted && !l.both);
  expect(between.length, `Completed to Completed lines: ${JSON.stringify(result)}`).toBeGreaterThan(0);
  expect(toOthers.length, "Completed to not Completed lines").toBeGreaterThan(0);
  for (const l of between) expect(l.stroke).toBe(result.done);
  for (const l of result.lines.filter((l) => !l.both)) expect(l.stroke).toBe(result.strong);
});

test("selecting a hovered node and closing it leaves nothing highlighted or dimmed", async ({
  page,
}) => {
  const { url } = await startPython(page);
  await openMap(page, url);
  const next = page.locator(".skill-node-recommended");
  await next.hover();
  await expect(page.locator(".edge-highlight").first()).toBeAttached();
  await next.getByRole("button").click();
  await expect(page.getByTestId("inspector")).toBeVisible();
  // Selected: its chain stays at full strength, others dim (colour, not opacity).
  await expect(next).toHaveAttribute("data-selected", "true");
  await expect(page.locator("[data-dimmed]").first()).toBeAttached();
  // Closed with the pointer: focus returns to the node without a keyboard highlight.
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByTestId("inspector")).toHaveCount(0);
  await expect(next.getByRole("button")).toBeFocused();
  await page.mouse.move(1, 1);
  await expect(page.locator(".edge-highlight")).toHaveCount(0);
  await expect(page.locator(".edge-faded")).toHaveCount(0);
  await expect(page.locator("[data-related]")).toHaveCount(0);
  await expect(page.locator("[data-dimmed], [data-selected]")).toHaveCount(0);
});
