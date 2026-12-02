"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const DeletionContext = createContext<(name: string) => void>(() => {});

/** Called by a card once its Adventure is deleted; the card itself goes away. */
export function useAnnounceDeletion() {
  return useContext(DeletionContext);
}

/**
 * The Dashboard's "Your Adventures" section. It outlives its cards, so after a
 * deletion it says what happened and takes focus on its heading. On a first
 * visit (`empty`) it shows nothing, unless the last Adventure was just deleted.
 */
export function AdventuresSection({
  empty,
  children,
}: {
  empty: boolean;
  children: ReactNode;
}) {
  const [deleted, setDeleted] = useState<{ name: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The deletion focus has already moved for, so a preserved page never repeats it. */
  const focused = useRef<{ name: string } | null>(null);

  useEffect(() => {
    if (!deleted || focused.current === deleted) return;
    focused.current = deleted;
    heading.current?.focus();
  }, [deleted]);

  return (
    <DeletionContext value={(name) => setDeleted({ name })}>
      {(!empty || deleted) && (
        <section aria-labelledby="adventures-heading" className="flex flex-col gap-4">
          <h2 id="adventures-heading" ref={heading} tabIndex={-1}>
            Your Adventures
          </h2>
          <p role="status" className={deleted ? undefined : "sr-only"}>
            {deleted && `${deleted.name} was deleted.`}
          </p>
          {children}
        </section>
      )}
    </DeletionContext>
  );
}
