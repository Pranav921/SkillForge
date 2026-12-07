import Link from "next/link";
import { Star } from "lucide-react";
import { connection } from "next/server";
import { levelProgress } from "@/domain/level-progress";
import { getCurrentUser } from "@/server/auth/session";
import { getUseCaseContext } from "@/server/context";
import { checkRuntimeConfig } from "@/server/runtime-config";
import { getDashboard } from "@/server/use-cases/adventures";
import { APP_NAME } from "@/lib/app-info";
import { AccountMenu } from "./account-menu";
import { TermTip } from "./term-tip";
import { XpCounter } from "./xp-counter";

/**
 * On every screen: the app name and, signed in, the Learner's Level badge, an XP
 * bar, the total XP and the account control. Signed out, a "Sign in" link.
 */
export async function AppHeader() {
  await connection();
  const user = await getCurrentUser();
  // With a bad setting, the header stays plain so the page can show its error view.
  if (!user || checkRuntimeConfig().length > 0) {
    return (
      <header className="app-header">
        <div className="page-width">
          <Link href="/" className="app-name">
            {APP_NAME}
          </Link>
          <Link href="/sign-in" className="ml-auto underline">
            Sign in
          </Link>
        </div>
      </header>
    );
  }
  const result = await getDashboard(await getUseCaseContext());
  if (!result.ok) throw new Error(result.error.message);
  const { totalXp } = result.value;
  const { level, xpIntoLevel, xpForLevel } = levelProgress(totalXp);

  return (
    <header className="app-header">
      <div className="page-width">
        <Link href="/" className="app-name">
          {APP_NAME}
        </Link>
        <span className="inline-flex items-center gap-0.5">
          <span data-testid="header-level" className="badge badge-level">
            <Star aria-hidden="true" size={16} />
            Level {level}
          </span>
          <TermTip term="Level" />
        </span>
        <div className="header-xp">
          <progress
            className="meter"
            aria-label="XP towards next Level"
            value={xpIntoLevel}
            max={xpForLevel}
          />
          <span data-testid="header-xp-progress" className="text-sm whitespace-nowrap">
            {xpIntoLevel} / {xpForLevel} XP to Level {level + 1}
          </span>
        </div>
        <span className="header-total inline-flex items-center whitespace-nowrap">
          {/* One span, so the space between the two words is kept. */}
          <span>
            <span className="text-sm text-muted">Total </span>
            <XpCounter totalXp={totalXp} />
          </span>
          <TermTip term="XP" />
        </span>
        <AccountMenu name={user.name} />
      </div>
    </header>
  );
}
