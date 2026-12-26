import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";

type Tone = "info" | "warning" | "error";

const ICONS = { info: Info, warning: AlertTriangle, error: AlertCircle } as const;

/**
 * The one inline message style: an icon, a title and one sentence, with an action when there
 * is one. Info is muted, a warning uses the accent and an error uses the danger colour; the
 * icon and the title carry the meaning too. An error (or `live`) is announced by a live region.
 */
export function Message({
  tone = "info",
  title,
  children,
  action,
  live,
  className = "",
}: {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** Announce the message: "alert" for errors by default. */
  live?: "alert" | "status" | null;
  className?: string;
}) {
  const Icon = ICONS[tone];
  // `live={null}`: no role, for a message already inside a live region.
  const role = live === null ? undefined : (live ?? (tone === "error" ? "alert" : undefined));
  return (
    <div role={role} className={`message message-${tone} ${className}`.trim()}>
      <Icon aria-hidden="true" size={18} className="message-icon" />
      <div className="message-body">
        <p className="message-title">{title}</p>
        {children && <p className="message-text">{children}</p>}
        {action}
      </div>
    </div>
  );
}
