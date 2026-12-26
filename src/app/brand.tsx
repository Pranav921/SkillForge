import type { CSSProperties } from "react";

/** The SkillForge mark: two Prerequisites joining into one Skill. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="brand-mark">
      <rect x="1" y="1" width="18" height="18" rx="5" fill="currentColor" />
      <circle cx="6.5" cy="6.5" r="1.8" className="brand-mark-dot" />
      <circle cx="13.5" cy="6.5" r="1.8" className="brand-mark-dot" />
      <circle cx="10" cy="14" r="2.2" className="brand-mark-dot" />
      <path d="M6.5 8.3 L10 12 M13.5 8.3 L10 12" className="brand-mark-line" strokeWidth="1.4" />
    </svg>
  );
}

const RADIUS = 15;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The Level number inside a ring that fills with the XP into the Level. Decorative. */
export function LevelRing({
  level,
  fraction,
  size = 32,
  fillFrom,
}: {
  level: number;
  /** 0 to 1: the share of the Level's XP already earned. */
  fraction: number;
  size?: number;
  /** When set, the ring fills once from this share to `fraction` (not under reduced motion). */
  fillFrom?: number;
}) {
  const filled = Math.min(1, Math.max(0, fraction)) * CIRCUMFERENCE;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden="true"
      className="level-ring"
      focusable="false"
    >
      <circle cx="18" cy="18" r={RADIUS} className="level-ring-track" />
      <circle
        cx="18"
        cy="18"
        r={RADIUS}
        className={fillFrom === undefined ? "level-ring-value" : "level-ring-value level-ring-fill"}
        style={
          fillFrom === undefined
            ? undefined
            : ({
                "--ring-from": `${Math.min(1, Math.max(0, fillFrom)) * CIRCUMFERENCE}px`,
                "--ring-to": `${filled}px`,
                "--ring-c": `${CIRCUMFERENCE}px`,
              } as CSSProperties)
        }
        strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
        transform="rotate(-90 18 18)"
      />
      <text x="18" y="18" textAnchor="middle" dominantBaseline="central" className="level-ring-text">
        {level}
      </text>
    </svg>
  );
}
