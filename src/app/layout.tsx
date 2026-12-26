import type { Metadata } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import "./globals.css";
import { APP_NAME } from "@/lib/app-info";
import { PageFocus } from "./page-focus";
import { Frame, FrameFooter, FooterSkeleton, FrameSkeleton } from "./shell";
import { SidebarScript } from "./sidebar-state";
import { ThemeScript } from "./theme-switch";

// Self-hosted (src/app/fonts): nothing is fetched from the network.
const plexSans = localFont({
  src: "./fonts/ibm-plex-sans_vf_latest_latin-wght-normal.woff2",
  weight: "100 700",
  variable: "--font-plex-sans",
  display: "swap",
});
const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono_latest_latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono_latest_latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Turn a learning goal into an RPG-style skill tree of quests.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeScript />
        <SidebarScript />
        <div className="shell">
          {/* The navigation depends on the session, so it renders at request time. The
              page is outside this boundary and never waits for it. */}
          <Suspense fallback={<FrameSkeleton />}>
            <Frame />
          </Suspense>
          <div id="shell-content" className="shell-content">
            {children}
            <Suspense fallback={<FooterSkeleton />}>
              <FrameFooter />
            </Suspense>
          </div>
        </div>
        {/* The path of a dynamic route is only known at request time. */}
        <Suspense>
          <PageFocus />
        </Suspense>
      </body>
    </html>
  );
}
