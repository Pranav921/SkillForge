"use client";

import "./globals.css";
import PageError from "./error";

/**
 * An error in the root layout itself. This replaces the layout, so it brings
 * its own document and styles.
 */
export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <PageError {...props} />
      </body>
    </html>
  );
}
