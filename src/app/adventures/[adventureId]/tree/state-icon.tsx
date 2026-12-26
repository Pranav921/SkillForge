import { CircleCheck, CirclePlay, Lock, Trophy } from "lucide-react";

/** The icon for a Skill state (or the Boss Quest): the same on the map, List and inspector. */
export function StateIcon({
  state,
  boss = false,
  size = 16,
}: {
  state: "locked" | "available" | "completed" | "conquered";
  boss?: boolean;
  size?: number;
}) {
  const Icon = boss
    ? Trophy
    : state === "locked"
      ? Lock
      : state === "available"
        ? CirclePlay
        : CircleCheck;
  return <Icon aria-hidden="true" size={size} className={`node-icon state-icon-${state}`} />;
}
