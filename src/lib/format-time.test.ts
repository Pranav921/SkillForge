import { expect, test } from "vitest";
import { formatLocalTime } from "./format-time";

// Dates are built from local parts, so the results hold in any time zone.
const now = new Date(2026, 10, 29, 23, 0);

test("a time today says Today", () => {
  expect(formatLocalTime(new Date(2026, 10, 29, 21, 46), now)).toBe("Today, 9:46 PM");
});

test("an earlier day shows its month and day", () => {
  expect(formatLocalTime(new Date(2026, 10, 28, 9, 5), now)).toBe("Nov 28, 9:05 AM");
});

test("another year is named", () => {
  expect(formatLocalTime(new Date(2025, 10, 29, 21, 46), now)).toBe("Nov 29, 2025, 9:46 PM");
});
