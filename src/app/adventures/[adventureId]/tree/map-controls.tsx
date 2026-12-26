"use client";

// The canvas controls (bottom-left), the keyboard shortcuts and the small key.
import { useEffect, useRef, useState } from "react";
import { useViewport } from "@xyflow/react";
import {
  CircleCheck,
  CircleHelp,
  CirclePlay,
  Crosshair,
  Lock,
  Maximize,
  Minus,
  Plus,
} from "lucide-react";

export interface MapActions {
  fit: () => void;
  goNext: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
}

const SHORTCUTS: [string, string][] = [
  ["f", "Fit the whole tree"],
  ["n", "Go to the next Skill"],
  ["+", "Zoom in"],
  ["-", "Zoom out"],
  ["?", "Show these shortcuts"],
  ["Esc", "Close this list"],
];

/** True while the keyboard is typing into something. */
function typing(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.getAttribute("role") === "textbox"
  );
}

export function MapControls({
  actions,
  hasNextStep,
  shortcuts,
}: {
  actions: MapActions;
  hasNextStep: boolean;
  /** Off in a preview inside a longer page, where keys belong to the page. */
  shortcuts: boolean;
}) {
  const { zoom } = useViewport();
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });

  useEffect(() => {
    if (!shortcuts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      const a = actionsRef.current;
      if (event.key === "Escape") {
        setHelpOpen((open) => {
          if (open) helpButton.current?.focus();
          return false;
        });
      } else if (event.key === "f") a.fit();
      else if (event.key === "n") a.goNext();
      else if (event.key === "+" || event.key === "=") a.zoomIn();
      else if (event.key === "-") a.zoomOut();
      else if (event.key === "?") setHelpOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts]);

  useEffect(() => {
    if (helpOpen) closeButton.current?.focus();
  }, [helpOpen]);

  return (
    <div className="map-controls-wrap">
      <div role="group" aria-label="Map controls" className="map-controls">
        <button type="button" className="map-btn" aria-label="Zoom out" onClick={actions.zoomOut}>
          <Minus aria-hidden="true" size={16} />
        </button>
        <button
          type="button"
          className="map-btn map-zoom"
          title="Reset zoom to 100%"
          onClick={actions.resetZoom}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="map-btn" aria-label="Zoom in" onClick={actions.zoomIn}>
          <Plus aria-hidden="true" size={16} />
        </button>
        <span aria-hidden="true" className="map-divider" />
        <button
          type="button"
          className="map-btn map-btn-text"
          aria-label="Fit"
          onClick={actions.fit}
        >
          <Maximize aria-hidden="true" size={16} />
          <span className="map-btn-label">Fit</span>
        </button>
        {hasNextStep && (
          <button
            type="button"
            className="map-btn map-btn-text"
            aria-label="Next"
            onClick={actions.goNext}
          >
            <Crosshair aria-hidden="true" size={16} />
            <span className="map-btn-label">Next</span>
          </button>
        )}
        {shortcuts && (
          <button
            ref={helpButton}
            type="button"
            className="map-btn map-btn-help"
            aria-label="Keyboard shortcuts"
            aria-expanded={helpOpen}
            title="Keyboard shortcuts (?)"
            onClick={() => setHelpOpen((open) => !open)}
          >
            <CircleHelp aria-hidden="true" size={16} />
          </button>
        )}
      </div>
      {helpOpen && (
        <div role="dialog" aria-label="Keyboard shortcuts" className="map-help">
          <dl>
            {SHORTCUTS.map(([key, text]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <button
            ref={closeButton}
            type="button"
            className="map-help-close"
            onClick={() => {
              setHelpOpen(false);
              helpButton.current?.focus();
            }}
          >
            Close
          </button>
        </div>
      )}
    </div>
  );
}

/** Three words and their icons, in a canvas corner; a "Key" button below 1100 px. */
export function MapKey() {
  const [open, setOpen] = useState(false);
  return (
    <div className="map-key" data-open={open ? "" : undefined}>
      <button
        type="button"
        className="map-key-toggle"
        aria-expanded={open}
        aria-controls="map-key-list"
        onClick={() => setOpen((o) => !o)}
      >
        Key
      </button>
      <ul id="map-key-list" aria-label="Key">
        <li>
          <CirclePlay aria-hidden="true" size={14} className="key-available" />
          Available
        </li>
        <li>
          <Lock aria-hidden="true" size={14} />
          Locked
        </li>
        <li>
          <CircleCheck aria-hidden="true" size={14} className="key-completed" />
          Completed
        </li>
      </ul>
    </div>
  );
}
