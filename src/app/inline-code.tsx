import { Fragment } from "react";

/** A backtick span: one or more characters between two backticks, none inside. */
const CODE_SPAN = /`([^`\n]+)`/g;

/**
 * Quiz text (a question, an option, a failed review's answer): backtick spans become
 * inline code and nothing else is parsed, so `a * b` keeps its asterisks.
 * `e2e/quiz-text.ts` removes the backticks with the same pattern.
 */
export function InlineCode({ text }: { text: string }) {
  const parts = text.split(CODE_SPAN);
  // split() with one capture group puts the code spans at the odd indexes.
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <code key={i} className="inline-code">
            {part}
          </code>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
