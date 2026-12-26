import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { plainText } from "../../e2e/quiz-text";
import { InlineCode } from "./inline-code";

const html = (text: string) => renderToStaticMarkup(<InlineCode text={text} />);

describe("InlineCode", () => {
  it("renders backtick spans as code", () => {
    expect(html("Which is `a == b`?")).toBe('Which is <code class="inline-code">a == b</code>?');
  });

  it("parses nothing else, so an option keeps its asterisks", () => {
    expect(html("a * b and **c**")).toBe("a * b and **c**");
  });

  it("leaves an unmatched backtick as text", () => {
    expect(html("a ` b")).toBe("a ` b");
  });

  it("is what the browser tests' plainText removes", () => {
    expect(plainText("Run `git init` in `repo`")).toBe("Run git init in repo");
    expect(plainText("a * b")).toBe("a * b");
  });
});
