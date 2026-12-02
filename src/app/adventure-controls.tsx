"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { nameProblem } from "@/domain/limits";
import { useAnnounceDeletion } from "./adventures-section";
import { ConfirmDialog } from "./confirm-dialog";
import {
  deleteAdventureAction,
  previewAdventureDeletionAction,
  renameAdventureAction,
} from "./actions";

interface Preview {
  xpLost: number;
  levelBefore: number;
  levelAfter: number;
}

/**
 * Rename and Delete for one Adventure card. Deleting always asks the server
 * for a preview first, and the confirmation states the XP it will remove.
 */
export function AdventureControls({
  adventureId,
  name,
}: {
  adventureId: string;
  name: string;
}) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** What is wrong with the typed name; shown next to its field. */
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const announceDeletion = useAnnounceDeletion();
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const nameErrorId = `name-error-${adventureId}`;
  const nameFieldRef = useRef<HTMLInputElement>(null);
  const renameButtonRef = useRef<HTMLButtonElement>(null);
  /** What takes focus once the rename form has opened or closed. */
  const focusNext = useRef<RefObject<HTMLElement | null> | null>(null);

  useEffect(() => {
    focusNext.current?.current?.focus();
    focusNext.current = null;
  }, [renaming]);

  function closeRename() {
    focusNext.current = renameButtonRef;
    setRenaming(false);
  }

  function cancelRename() {
    closeRename();
    setDraftName(name);
    setError(null);
    setNameError(null);
  }

  function save() {
    setError(null);
    const problem = nameProblem(draftName);
    setNameError(problem);
    if (problem) return;
    startTransition(async () => {
      const res = await renameAdventureAction({ adventureId, name: draftName });
      if (res.ok) closeRename();
      else if (res.error.code === "invalid_input") setNameError(res.error.message);
      else setError(res.error.message);
    });
  }

  function askToDelete() {
    setError(null);
    startTransition(async () => {
      const res = await previewAdventureDeletionAction(adventureId);
      if (res.ok) setPreview(res.value);
      else setError(res.error.message);
    });
  }

  function confirmDelete() {
    startTransition(async () => {
      const res = await deleteAdventureAction({ adventureId, confirmed: true });
      setPreview(null);
      if (res.ok) announceDeletion(name);
      else setError(res.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <p role="alert">{error}</p>}
      {renaming ? (
        <form
          aria-label={`Rename ${name}`}
          className="flex flex-wrap items-center gap-2"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || pending) return;
            e.preventDefault();
            cancelRename();
          }}
        >
          <div className="flex w-full flex-col gap-1 text-sm">
            <label className="flex flex-col gap-1">
              Adventure name
              <input
                ref={nameFieldRef}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  setNameError(null);
                }}
                required
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? nameErrorId : undefined}
                className="field"
              />
            </label>
            {nameError && (
              <p id={nameErrorId} role="alert" className="field-error">
                {nameError}
              </p>
            )}
          </div>
          <button type="submit" disabled={pending} className="btn btn-primary">
            Save name
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={cancelRename}
            className="btn btn-secondary"
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            ref={renameButtonRef}
            aria-label={`Rename ${name}`}
            onClick={() => {
              setDraftName(name);
              focusNext.current = nameFieldRef;
              setRenaming(true);
            }}
            className="btn btn-secondary btn-small"
          >
            Rename
          </button>
          <button
            type="button"
            ref={deleteButtonRef}
            aria-label={`Delete ${name}`}
            disabled={pending}
            onClick={askToDelete}
            className="btn btn-destructive btn-small"
          >
            Delete
          </button>
        </div>
      )}
      {preview && (
        <ConfirmDialog
          headingId={`delete-heading-${adventureId}`}
          returnFocusRef={deleteButtonRef}
          heading={`Delete ${name}?`}
          onClose={() => setPreview(null)}
          actions={
            <>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={pending}
                className="btn btn-destructive"
              >
                Delete Adventure
              </button>
              <button
                type="button"
                data-autofocus
                onClick={() => setPreview(null)}
                disabled={pending}
                className="btn btn-secondary"
              >
                Cancel
              </button>
            </>
          }
        >
          <p>
            This will remove {preview.xpLost} XP from your total
            {preview.levelAfter < preview.levelBefore
              ? `, taking you from Level ${preview.levelBefore} to Level ${preview.levelAfter}`
              : ""}
            . The Adventure and all its progress will be deleted. This cannot be
            undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
