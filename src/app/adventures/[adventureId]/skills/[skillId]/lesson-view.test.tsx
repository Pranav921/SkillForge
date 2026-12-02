import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadAllStarterTrees } from "@/server/starter-trees";
import { LessonMarkdown, LessonView, TaskText } from "./lesson-view";

describe("TaskText", () => {
  it("shows an older plain-text task literally", () => {
    const task = 'Put it under an if __name__ == "__main__": guard.';
    const html = renderToStaticMarkup(<TaskText task={task} />);
    expect(html).toContain("if __name__ == &quot;__main__&quot;: guard.");
    expect(html).not.toContain("<strong>");
  });

  it("renders numbered steps as an ordered list", () => {
    const task = "Build it.\n\n1. Add a `__name__` guard.\n2. Run it.";
    const html = renderToStaticMarkup(<TaskText task={task} />);
    expect(html).toContain("<ol>");
    expect(html).toContain("<code>__name__</code>");
  });

  it("renders every Starter Tree task and capstone as numbered steps", () => {
    const tasks = loadAllStarterTrees().flatMap((loaded) =>
      loaded.ok
        ? [
            ...Object.values(loaded.value.tree.skills).flatMap((s) =>
              s.quest.type === "practical" ? [s.quest.task] : [],
            ),
            loaded.value.tree.bossQuest.capstoneTask,
          ]
        : [],
    );
    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks) {
      expect(renderToStaticMarkup(<TaskText task={task} />)).toContain("<ol>");
    }
  });
});

const UNSAFE = [
  "Intro text.",
  "",
  "<script>alert('x')</script>",
  "",
  '<img src="x" onerror="alert(1)">',
  "",
  "[click me](javascript:alert(1))",
  "",
  "![pic](javascript:alert(2))",
  "",
  "[ok](https://example.com/docs)",
].join("\n");

describe("LessonMarkdown", () => {
  const html = renderToStaticMarkup(<LessonMarkdown body={UNSAFE} />);

  it("shows raw HTML only as inert text: no script element, no event-handler attribute", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain("&lt;script&gt;");
    // No real tag carries an event handler; the text is escaped.
    expect(html).not.toMatch(/<[^>]*onerror/i);
    expect(html).not.toMatch(/<img[^>]*src=/i);
    expect(html).toContain("Intro text.");
  });

  it("renders no javascript: link target", () => {
    expect(html).not.toMatch(/javascript:/i);
    expect(html).toContain("click me");
  });

  it("shows even a safe web link as plain text", () => {
    expect(html).not.toMatch(/<a[\s>]/i);
    expect(html).not.toContain("example.com");
    expect(html).toContain("<p>ok</p>");
  });
});

describe("LessonMarkdown links", () => {
  it.each([
    ["inline", "[guide](https://example.com)", "guide"],
    ["titled", '[guide](https://example.com "Title")', "guide"],
    ["reference", "[guide][1]\n\n[1]: https://example.com", "guide"],
    ["autolink", "<https://example.com>", "https://example.com"],
    ["email autolink", "<a@b.example>", "a@b.example"],
    ["slashless", "[guide](https:evil.example/x)", "guide"],
    ["formatted", "[**guide**](https://example.com)", "<strong>guide</strong>"],
  ])("renders no <a> for an %s link, only its text", (_n, body, text) => {
    const html = renderToStaticMarkup(<LessonMarkdown body={body} />);
    expect(html).not.toMatch(/<a[\s>]|href=/i);
    expect(html).toContain(text);
  });
});

describe("LessonMarkdown structure", () => {
  const html = renderToStaticMarkup(
    <LessonMarkdown
      body={["# One", "## Two", "### Three", "- a", "- b", "1. x", "2. y", "```python", "print(1)", "```"].join(
        "\n",
      )}
    />,
  );

  it("starts headings at h3, so the page keeps one h1 and the Lesson sits under its h2", () => {
    expect(html).not.toMatch(/<h1|<h2/);
    expect(html).toContain("<h3>One</h3>");
    expect(html).toContain("<h4>Two</h4>");
    expect(html).toContain("<h5>Three</h5>");
  });

  it("renders lists and a keyboard-reachable code block", () => {
    expect(html).toContain("<ul>");
    expect(html).toContain("<ol>");
    expect(html).toMatch(/<pre tabindex="0"><code[^>]*>print\(1\)/);
  });
});

describe("LessonMarkdown images", () => {
  it.each([
    ["https://", "https://tracker.example/x.png"],
    ["protocol-relative", "//tracker.example/x.png"],
    ["data:", "data:image/png;base64,AAAA"],
  ])("never renders a live image for a %s source", (_n, src) => {
    const html = renderToStaticMarkup(
      <LessonMarkdown body={`Before ![diagram alt](${src}) after`} />,
    );
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toContain("tracker.example");
    expect(html).not.toContain("data:");
    expect(html).toContain("diagram alt");
  });
});

describe("Starter Tree Lessons", () => {
  const lessons = loadAllStarterTrees().flatMap((loaded) =>
    loaded.ok
      ? Object.entries(loaded.value.tree.skills).map(([id, s]) => ({
          id: `${loaded.value.id}/${id}`,
          body: s.lesson.body,
        }))
      : [],
  );

  it("shows the main guard as real Python", () => {
    const { body } = lessons.find((l) => l.id.endsWith("/modules-and-packages"))!;
    const html = renderToStaticMarkup(<LessonMarkdown body={body} />);
    const text = html.replace(/<[^>]*>/g, "").replaceAll("&quot;", '"');
    expect(text).toContain('if __name__ == "__main__":');
    expect(text).toContain('because __name__ equals "__main__" only');
  });

  it("renders no bold text in place of an identifier", () => {
    expect(lessons.length).toBeGreaterThan(0);
    for (const { id, body } of lessons) {
      // Underscores outside code that Markdown would read as bold.
      const html = renderToStaticMarkup(<LessonMarkdown body={body} />);
      const bold = [...html.matchAll(/<strong>(.*?)<\/strong>/g)].map((m) => m[1]);
      const prose = body.replace(/```[\s\S]*?```|`[^`]*`/g, "");
      expect(
        bold.filter((word) => prose.includes(`__${word}__`)),
        id,
      ).toEqual([]);
    }
  });
});

describe("LessonView", () => {
  const lesson = {
    body: "Worked example: run git init.",
    learningObjectives: ["Explain a repository"],
    searchPhrases: ["what is a git repository"],
    links: [
      { title: "Pro Git", url: "https://git-scm.com/book" },
      { title: "Bad", url: "javascript:alert(1)" },
    ],
  };

  it("shows objectives, body, search phrases and safe links only", () => {
    const html = renderToStaticMarkup(<LessonView lesson={lesson} />);
    expect(html).toContain("Explain a repository");
    expect(html).toContain("Worked example: run git init.");
    expect(html).toContain("what is a git repository");
    expect(html).toContain('href="https://git-scm.com/book"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toContain("Bad");
  });

  it("puts the objectives first and search phrases and links in a Further study card", () => {
    const html = renderToStaticMarkup(<LessonView lesson={lesson} />);
    expect(html.indexOf("Learning objectives")).toBeLessThan(html.indexOf("Worked example"));
    expect(html.indexOf("Worked example")).toBeLessThan(html.indexOf("Further study"));
    const card = html.slice(html.indexOf("Further study"));
    expect(card).toContain("what is a git repository");
    expect(card).toContain("Pro Git");
  });

  it("omits the link and search sections when empty", () => {
    const html = renderToStaticMarkup(
      <LessonView lesson={{ ...lesson, searchPhrases: [], links: [] }} />,
    );
    expect(html).not.toContain("Search phrases");
    expect(html).not.toContain("Links");
    expect(html).not.toContain("Further study");
  });
});
