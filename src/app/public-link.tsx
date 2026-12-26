"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** A public header link that marks the page you are on: `aria-current` plus a bar under it. */
export function PublicLink({
  href,
  className = "",
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const current = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      className={`public-link ${className}`.trim()}
      aria-current={current ? "page" : undefined}
    >
      {children}
    </Link>
  );
}
