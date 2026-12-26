import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const APP_DIR = __dirname;
const css = readFileSync(join(APP_DIR, "globals.css"), "utf8");

/** Reads `--name: light-dark(<light>, <dark>)` declarations from the :root block. */
function readTokens() {
  const tokens = new Map<string, { light: string; dark: string }>();
  const re = /(--[a-z-]+):\s*light-dark\(\s*([^,]+?)\s*,\s*([^;]+?)\s*\)\s*;/g;
  for (const m of css.matchAll(re)) tokens.set(m[1], { light: m[2], dark: m[3] });
  return tokens;
}
const tokens = readTokens();

function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => channel(Number.parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function colour(token: string, theme: "light" | "dark") {
  const t = tokens.get(`--${token}`);
  if (!t) throw new Error(`--${token} is not declared in globals.css`);
  return t[theme];
}

/** The design system's contrast table: foreground, backgrounds, minimum. */
const TABLE: [string, string[], number][] = [
  ["text", ["surface", "canvas", "raised"], 4.5],
  ["muted", ["surface", "canvas", "raised"], 4.5],
  ["faint", ["surface", "canvas", "raised"], 4.5],
  ["accent", ["canvas", "surface", "available-bg"], 4.5],
  ["on-accent", ["accent-fill", "accent-fill-hover"], 4.5],
  ["done", ["surface", "canvas"], 3],
  ["done-text", ["surface"], 4.5],
  ["danger", ["surface", "canvas"], 4.5],
  ["line-strong", ["canvas", "surface"], 3],
  ["edge-done", ["canvas", "surface"], 3],
  ["focus", ["canvas", "surface"], 3],
];

describe("Forge colour tokens", () => {
  it("declares every token of the design system", () => {
    const names = new Set(TABLE.flatMap(([fg, bgs]) => [fg, ...bgs]));
    for (const name of [...names, "line", "overlay"]) {
      expect(tokens.has(`--${name}`), `--${name} is missing`).toBe(true);
    }
  });

  for (const theme of ["light", "dark"] as const) {
    for (const [fg, backgrounds, minimum] of TABLE) {
      for (const bg of backgrounds) {
        it(`${theme}: --${fg} on --${bg} is at least ${minimum}:1`, () => {
          expect(ratio(colour(fg, theme), colour(bg, theme))).toBeGreaterThanOrEqual(minimum);
        });
      }
    }
  }

  it("fills the Recommended next node visibly differently from the canvas and an Available node", () => {
    // Ticket 15: the dark fill was 1.01:1 against --surface, so only the border told them apart.
    for (const bg of ["canvas", "surface"]) {
      expect(ratio(colour("available-bg", "dark"), colour(bg, "dark"))).toBeGreaterThanOrEqual(1.1);
    }
    expect(colour("available-bg", "dark").toLowerCase()).toBe("#331f10");
    expect(ratio(colour("available-bg", "light"), colour("surface", "light"))).toBeGreaterThanOrEqual(1.05);
  });

  it("uses the documented canvas colours", () => {
    expect(colour("canvas", "dark").toLowerCase()).toBe("#0e0f12");
    expect(colour("canvas", "light").toLowerCase()).toBe("#f7f7f5");
    expect(colour("accent", "dark").toLowerCase()).toBe("#ff8a3d");
    expect(colour("accent", "light").toLowerCase()).toBe("#c2410c");
  });

  it("pins color-scheme on :root and the two data-theme values", () => {
    expect(css).toMatch(/:root\s*\{\s*color-scheme:\s*light dark;/);
    expect(css).toMatch(/\[data-theme="light"\]\s*\{\s*color-scheme:\s*light;/);
    expect(css).toMatch(/\[data-theme="dark"\]\s*\{\s*color-scheme:\s*dark;/);
  });
});

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

describe("Forge is flat and still", () => {
  const files = cssFiles(APP_DIR);
  it("finds the stylesheet", () => {
    expect(files.length).toBeGreaterThan(0);
  });
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    it(`${file.slice(APP_DIR.length + 1)} has no gradient`, () => {
      expect(text).not.toMatch(/gradient\(/);
    });
    it(`${file.slice(APP_DIR.length + 1)} has no infinite animation`, () => {
      expect(text).not.toMatch(/\binfinite\b/);
    });
  }
});
