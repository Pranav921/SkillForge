/**
 * Quiz text as the page shows it: inline-code backticks are rendered as <code>, so an
 * accessible name or expected text no longer has them. Nothing else is parsed. This is
 * the same pattern as `InlineCode` in `src/app/inline-code.tsx`.
 */
export function plainText(text: string): string {
  return text.replace(/`([^`\n]+)`/g, "$1");
}
