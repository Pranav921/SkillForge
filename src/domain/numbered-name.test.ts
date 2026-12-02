import { expect, test } from "vitest";
import { MAX_NAME_LENGTH, numberedName } from "./limits";

test("a free name is kept", () => {
  expect(numberedName("Python Basics", ["Chess Basics"])).toBe("Python Basics");
});

test("a taken name gets the next free number", () => {
  const taken = ["Python Basics"];
  expect(numberedName("Python Basics", taken)).toBe("Python Basics (2)");
  expect(
    numberedName("Python Basics", [...taken, "Python Basics (2)", "Python Basics (4)"]),
  ).toBe("Python Basics (3)");
});

test("a numbered long name stays within the name limit", () => {
  const long = "a".repeat(MAX_NAME_LENGTH);
  const second = numberedName(long, [long]);
  expect(second).toHaveLength(MAX_NAME_LENGTH);
  expect(second.endsWith(" (2)")).toBe(true);
  expect(numberedName(long, [long, second]).endsWith(" (3)")).toBe(true);
});
