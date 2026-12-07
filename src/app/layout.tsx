import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "./globals.css";
import { APP_NAME } from "@/lib/app-info";
import { AppHeader } from "./app-header";
import { PageFocus } from "./page-focus";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Turn a learning goal into an RPG-style skill tree of quests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {/* The header reads the database, so it renders at request time. */}
        <Suspense
          fallback={
            <header className="app-header">
              <div className="page-width">Loading…</div>
            </header>
          }
        >
          <AppHeader />
        </Suspense>
        {children}
        <footer className="app-footer">
          <div className="page-width">
            <Link href="/privacy">Privacy notice</Link>
          </div>
        </footer>
        {/* The path of a dynamic route is only known at request time. */}
        <Suspense>
          <PageFocus />
        </Suspense>
      </body>
    </html>
  );
}
