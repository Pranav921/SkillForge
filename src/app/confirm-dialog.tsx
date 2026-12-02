"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * A native modal confirmation. showModal() makes the rest of the page inert and
 * Escape closes it (calling `onClose`). Focus moves to the Cancel button, the safe
 * choice, and goes back to the element that had it when the dialog opened.
 */
export function ConfirmDialog({
  headingId,
  heading,
  onClose,
  children,
  actions,
  returnFocusRef,
}: {
  /** The opener, when it may have lost focus (for example by being disabled) before the dialog opened. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  headingId: string;
  heading: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Buttons. The one marked `data-autofocus` takes focus first. */
  actions: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    const opener = returnFocusRef?.current;
    return () => {
      const target = opener ?? previous;
      if (target?.isConnected && target !== document.body) target.focus();
    };
  }, [returnFocusRef]);
  // After every render: a button that was disabled when the dialog opened (while
  // an action was pending) can only take focus once it is enabled.
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current) return;
    const target = ref.current?.querySelector<HTMLElement>("[data-autofocus]:not(:disabled)");
    if (!target) return;
    target.focus();
    placed.current = document.activeElement === target;
  });
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={headingId}
      onClose={onClose}
      className="confirm-dialog p-5"
    >
      <h3 id={headingId} className="mb-2">
        {heading}
      </h3>
      {children}
      <div className="mt-4 flex flex-wrap gap-2">{actions}</div>
    </dialog>
  );
}
