"use client";

import { useLayoutEffect } from "react";
import { THEME_SCRIPT } from "./theme-switch";

/**
 * Light and dark tokens for a page that has no layout, stylesheet or fonts: the same values as
 * globals.css, as light-dark() pairs.
 */
const STYLES = `
:root{color-scheme:light dark;--canvas:light-dark(#f7f7f5,#0e0f12);--text:light-dark(#17181b,#ecedef);--muted:light-dark(#5d626b,#9ba1ac);--line-strong:light-dark(#8a8f98,#626874);--accent-fill:light-dark(#c2410c,#ff8a3d);--on-accent:light-dark(#fff,#1a0d04);--danger:light-dark(#b42318,#ff8f8f);--focus:light-dark(#2557d6,#7aa7ff)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;justify-content:center;align-items:flex-start;padding:4rem 1rem;background:var(--canvas);color:var(--text);font:0.875rem/1.43 "IBM Plex Sans",ui-sans-serif,system-ui,"Segoe UI",sans-serif}
main{width:100%;max-width:28rem}
section{display:flex;flex-direction:column;align-items:flex-start;gap:.75rem}
h1{margin:0;font-size:1.25rem;line-height:1.75rem;font-weight:600}
p{margin:0;color:var(--muted)}
svg{color:var(--danger)}
.actions{display:flex;flex-wrap:wrap;gap:.75rem;padding-top:.5rem}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:2.25rem;padding:.375rem .875rem;border:1px solid var(--line-strong);border-radius:6px;background:transparent;color:var(--text);font:inherit;font-weight:500;text-decoration:none;cursor:pointer}
.primary{background:var(--accent-fill);border-color:var(--accent-fill);color:var(--on-accent);font-weight:600}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
`;

/**
 * An error in the root layout itself. This replaces the layout, so it brings its own
 * document, styles and theme logic. Nothing about the error is shown.
 */
export default function GlobalError({ retry }: { error?: unknown; retry: () => void }) {
  // A script React inserts on the client never runs, so apply the stored choice here too.
  useLayoutEffect(() => {
    try {
      const t = localStorage.getItem("skillforge-theme");
      if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    } catch {
      // Storage unavailable: the system theme stays.
    }
  }, []);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>Something went wrong · SkillForge</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style dangerouslySetInnerHTML={{ __html: STYLES }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <main>
          <section role="alert" aria-labelledby="error-heading">
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
          <h1 id="error-heading">Something went wrong</h1>
          <p>SkillForge could not be shown.</p>
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => retry()}>
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="btn">
              Go to Home
            </a>
          </div>
          </section>
        </main>
      </body>
    </html>
  );
}
