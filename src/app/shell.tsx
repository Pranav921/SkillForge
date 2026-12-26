import Link from "next/link";
import { connection } from "next/server";
import { levelProgress } from "@/domain/level-progress";
import { APP_NAME } from "@/lib/app-info";
import { getSignedInUser } from "@/server/context";
import { getRequestDashboard } from "@/server/dashboard";
import { checkRuntimeConfig } from "@/server/runtime-config";
import { AppShell } from "./app-shell";
import { Mark } from "./brand";
import { PublicLink } from "./public-link";
import { ShellHint } from "./sidebar-state";
import { ThemeSwitch } from "./theme-switch";

/**
 * The frame's navigation, decided from the session: signed in, the workspace (sidebar and
 * phone top bar); signed out, a slim public header. It reads the database, so it renders at
 * request time, inside a <Suspense> whose fallback is `FrameSkeleton`. The page itself is
 * not inside it: only the navigation waits for the session.
 */
export async function Frame() {
  await connection();
  const user = await getSignedInUser();
  // With a bad setting, the frame stays plain so the page can show its error view.
  if (!user || checkRuntimeConfig().length > 0) {
    return (
      <>
        <ShellHint shell="public" />
        <PublicHeader />
      </>
    );
  }
  const result = await getRequestDashboard();
  if (!result.ok) throw new Error(result.error.message);
  const { totalXp, adventures } = result.value;
  const { level, xpIntoLevel, xpForLevel } = levelProgress(totalXp);
  return (
    <>
      <ShellHint shell="workspace" />
      <AppShell
        data={{
          name: user.name,
          totalXp,
          level,
          xpIntoLevel,
          xpForLevel,
          adventures: adventures.map(({ id, name, completedSkills, skillCount }) => ({
            id,
            name,
            completedSkills,
            skillCount,
          })),
        }}
      />
    </>
  );
}

/** Signed out: the footer below the page. Signed in: nothing. */
export async function FrameFooter() {
  await connection();
  const user = await getSignedInUser();
  if (user && checkRuntimeConfig().length === 0) return null;
  return <PublicFooter />;
}

/** The mark, Demo, Privacy notice, the theme and Sign in. */
function PublicHeader() {
  return (
    <header className="public-header">
      <div className="page-width">
        <Link href="/" className="public-brand">
          <Mark />
          <span className="public-brand-name">{APP_NAME}</span>
        </Link>
        <nav aria-label="Main" className="public-nav">
          <PublicLink href="/demo">Demo</PublicLink>
          <PublicLink href="/privacy" className="public-link-privacy">
            Privacy notice
          </PublicLink>
        </nav>
        <span className="public-actions">
          <ThemeSwitch variant="icons" />
          <PublicLink href="/sign-in" className="public-signin">
            Sign in
          </PublicLink>
        </span>
      </div>
    </header>
  );
}

function PublicFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`app-footer ${className}`.trim()}>
      <div className="page-width">
        <Link href="/privacy">Privacy notice</Link>
      </div>
    </footer>
  );
}

/**
 * The frame before the session is known. Both frames are drawn; the pre-paint script's
 * `html[data-shell]` hint (see sidebar-state.tsx) shows one: the public header by default,
 * the workspace's sidebar or top bar when this browser last showed the workspace.
 */
export function FrameSkeleton() {
  return (
    <>
      <header
        className="public-header shell-skeleton skel-pub"
        data-skeleton="public"
        aria-hidden="true"
      >
        <div className="page-width">
          <span className="sk skeleton-brand" />
        </div>
      </header>
      <div className="shell-topbar shell-skeleton skel-ws" data-skeleton="workspace" />
      <aside className="shell-sidebar shell-skeleton skel-ws" aria-hidden="true">
        <div className="sb-head">
          <span className="sk skeleton-brand" />
        </div>
        <div className="sb-nav">
          <span className="sk" />
          <span className="sk" />
          <span className="sk" />
        </div>
        <div className="sb-foot">
          <span className="sk skeleton-level" />
        </div>
      </aside>
    </>
  );
}

/** Holds the public footer's place until the session is known (hidden for the workspace). */
export function FooterSkeleton() {
  return <PublicFooter className="skel-pub" />;
}
