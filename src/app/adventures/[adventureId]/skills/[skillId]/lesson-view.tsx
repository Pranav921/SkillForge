import type { ComponentPropsWithoutRef } from "react";
import { BookOpenText, Target } from "lucide-react";
import Markdown from "react-markdown";
import type { SkillLesson } from "@/server/use-cases/knowledge-quest";

/** Only web links are ever made clickable. */
function isWebUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

function lessonHeading(Tag: "h3" | "h4" | "h5" | "h6") {
  return function LessonHeading({
    node,
    ...props
  }: ComponentPropsWithoutRef<"h1"> & { node?: unknown }) {
    void node;
    return <Tag {...props} />;
  };
}

/**
 * Lesson text is untrusted (it may be AI-written). It is rendered as Markdown
 * with raw HTML left disabled (react-markdown's default; no plugin enables it).
 * The body never holds a clickable link: a link is shown as its text, and an
 * image as its alt text. Links live only in the hand-checked `links` list.
 */
export function LessonMarkdown({ body }: { body: string }) {
  return (
    <Markdown
      components={{
        // The Lesson sits under the page's h2, so Markdown headings start at h3.
        h1: lessonHeading("h3"),
        h2: lessonHeading("h4"),
        h3: lessonHeading("h5"),
        h4: lessonHeading("h6"),
        h5: lessonHeading("h6"),
        h6: lessonHeading("h6"),
        // A code block that scrolls sideways must be reachable by keyboard.
        pre: ({ node, ...props }) => {
          void node;
          return <pre {...props} tabIndex={0} />;
        },
        a: ({ children }) => <>{children}</>,
        // Images are never loaded (that would contact an outside server);
        // the alt text is shown as plain text instead.
        img: ({ alt }) => <>{alt ?? ""}</>,
      }}
    >
      {body}
    </Markdown>
  );
}

/** A line that opens a numbered list. */
const FIRST_STEP = /^ {0,3}1[.)][ \t]+\S/m;

/**
 * A Practical task or capstone. One written as numbered steps is Markdown. An
 * Adventure may still hold an older plain-text task, which is shown literally:
 * Markdown would change identifiers such as __name__.
 */
export function TaskText({ task }: { task: string }) {
  return FIRST_STEP.test(task) ? (
    <LessonMarkdown body={task} />
  ) : (
    <p className="whitespace-pre-wrap">{task}</p>
  );
}

export function LessonView({ lesson }: { lesson: SkillLesson }) {
  const links = lesson.links.filter((l) => isWebUrl(l.url));
  return (
    <>
      <div className="objectives-card" data-testid="learning-objectives">
        <h3>
          <Target aria-hidden="true" size={20} />
          Learning objectives
        </h3>
        <ul>
          {lesson.learningObjectives.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </div>
      <div className="readable lesson-prose" data-testid="lesson-body">
        <LessonMarkdown body={lesson.body} />
      </div>
      {(lesson.searchPhrases.length > 0 || links.length > 0) && (
        <div className="card further-study" data-testid="further-study">
          <h3>
            <BookOpenText aria-hidden="true" size={20} />
            Further study
          </h3>
          {lesson.searchPhrases.length > 0 && (
            <div>
              <h4>Search phrases</h4>
              <ul>
                {lesson.searchPhrases.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {links.length > 0 && (
            <div>
              <h4>Links</h4>
              <ul>
                {links.map((l) => (
                  <li key={l.url}>
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {l.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );
}
