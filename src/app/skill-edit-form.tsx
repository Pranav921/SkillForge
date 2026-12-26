"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { Pencil } from "lucide-react";
import { editSkillAction } from "./actions";
import { Message } from "./message";

const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 500;

/**
 * Edits a Skill's name and description only. Tier, Prerequisites, Lesson and
 * Quest have no controls here, and the server accepts nothing else.
 */
export function SkillEditForm({
  skillId,
  adventureId,
  name,
  description,
}: {
  skillId: string;
  adventureId: string;
  name: string;
  description: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [draftDescription, setDraftDescription] = useState(description);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const nameFieldRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  /** What takes focus once the form has opened or closed. */
  const focusNext = useRef<RefObject<HTMLElement | null> | null>(null);

  useEffect(() => {
    focusNext.current?.current?.focus();
    focusNext.current = null;
  }, [editing]);

  function closeForm() {
    focusNext.current = editButtonRef;
    setEditing(false);
    setError(null);
  }

  if (!editing) {
    return (
      <button
        type="button"
        ref={editButtonRef}
        onClick={() => {
          setDraftName(name);
          setDraftDescription(description);
          focusNext.current = nameFieldRef;
          setEditing(true);
        }}
        className="btn btn-ghost btn-small self-start"
      >
        <Pencil aria-hidden="true" size={14} />
        Edit Skill
      </button>
    );
  }

  return (
    <form
      className="quest-edit-form flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await editSkillAction({
            skillId,
            adventureId,
            name: draftName,
            description: draftDescription,
          });
          if (res.ok) closeForm();
          else setError(res.error.message);
        });
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || pending) return;
        e.preventDefault();
        closeForm();
      }}
    >
      {error && (
        <Message tone="error" title="Not saved">
          {error}
        </Message>
      )}
      <label className="flex flex-col gap-1">
        Skill name
        <input
          ref={nameFieldRef}
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          maxLength={MAX_NAME_LENGTH}
          required
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1">
        Skill description
        <textarea
          value={draftDescription}
          onChange={(e) => setDraftDescription(e.target.value)}
          maxLength={MAX_DESCRIPTION_LENGTH}
          rows={4}
          className="field"
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-primary">
          Save Skill
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={closeForm}
          className="btn btn-secondary"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
