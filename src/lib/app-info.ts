export const APP_NAME = "SkillForge";

/** A page's document title: its parts, then the app name. */
export function pageTitle(...parts: string[]): string {
  return [...parts, APP_NAME].join(" · ");
}
