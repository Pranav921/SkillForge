"use client";

import { useState } from "react";
import { DELETE_CONFIRMATION_WORD } from "@/lib/account";
import { ConfirmDialog } from "../confirm-dialog";

/** The "Delete account" control: a dialog that needs the confirmation word typed. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [pending, setPending] = useState(false);
  const ready = word === DELETE_CONFIRMATION_WORD && !pending;
  const close = () => {
    setOpen(false);
    setWord("");
  };
  return (
    <>
      <button type="button" className="btn btn-destructive self-start" onClick={() => setOpen(true)}>
        Delete account
      </button>
      {open && (
        <ConfirmDialog
          headingId="delete-account-heading"
          heading="Delete your account?"
          onClose={close}
          actions={
            <>
              <button
                type="submit"
                form="delete-account-form"
                disabled={!ready}
                className="btn btn-destructive"
              >
                {pending ? "Deleting…" : "Delete my account"}
              </button>
              <button type="button" data-autofocus className="btn btn-secondary" onClick={close}>
                Cancel
              </button>
            </>
          }
        >
          <p className="delete-account-text">
            This is permanent. Your Adventures, Attempts, Completions and XP are deleted and cannot
            be recovered.
          </p>
          {/* A plain form post, so the answer loads a new document. */}
          <form
            id="delete-account-form"
            method="post"
            action="/account/delete"
            onSubmit={() => setPending(true)}
          >
            <label className="flex flex-col gap-1">
              Type {DELETE_CONFIRMATION_WORD} to confirm
              <input
                name="confirmation"
                className="field"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={word}
                onChange={(e) => setWord(e.target.value)}
              />
            </label>
          </form>
        </ConfirmDialog>
      )}
    </>
  );
}
