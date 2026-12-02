/** Comments and strings, which can hold text that looks like a selector. Escapes are kept. */
const NOT_SELECTORS = /(\\[\s\S])|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g;

/** The class names in a stylesheet's rule selectors. */
function classNames(css: string): Set<string> {
  const code = css.replace(NOT_SELECTORS, (_, escape?: string) => escape ?? " ");
  const names = new Set<string>();
  // A rule's selector is the text before its "{". At-rules have no selector.
  for (const [, prelude] of code.matchAll(/([^{};]+)\{/g)) {
    if (prelude.trim().startsWith("@")) continue;
    // An escaped name (as in Tailwind's utilities) is read whole, never as a plain one.
    for (const [, name] of prelude.matchAll(/\.(-?(?:[_a-zA-Z]|\\.)(?:[\w-]|\\.)*)/g)) {
      names.add(name);
    }
  }
  return names;
}

/** The class selectors that `source` defines and the `served` CSS lacks. */
export function missingClassSelectors(source: string, served: string): string[] {
  const present = classNames(served);
  return [...classNames(source)].filter((name) => !present.has(name)).map((name) => `.${name}`);
}
