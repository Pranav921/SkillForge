"use client";

// What a Skill node and the Boss Quest node share: a bordered frame with handles for the
// lines, one button that holds all the text, connection highlighting and revealing.
import {
  createContext,
  useContext,
  useRef,
  type Dispatch,
  type FocusEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Handle, Position } from "@xyflow/react";
import {
  LAYOUT_NODE_WIDTH,
  type Box,
  type Direction,
} from "@/domain/graph-layout";

/**
 * What the nodes need from the map. A context, so a highlight changes no node object and
 * the library measures nothing again.
 */
export const MapContext = createContext<{
  direction: Direction;
  /** The nodes at the other ends of the highlighted lines. */
  related: ReadonlySet<string>;
  /** The node whose connections are lit (hovered, else focused; none once a node is selected): it takes the emphasis. */
  highlightedId: string | null;
  setFocusedId: Dispatch<SetStateAction<string | null>>;
  /** Moves the view so a node (and, from the keyboard, its Prerequisites) is in view. */
  reveal: (box: Box, prerequisiteBoxes: Box[], byKeyboard: boolean) => void;
  /** A node was chosen: select it (or, in a preview, open its page). */
  choose: (id: string, href: string | null) => void;
  /** The selected node, and the nodes kept at full strength with it (chain and unlocks). */
  selectedId: string | null;
  kept: ReadonlySet<string>;
  /** Skills that just became Available (a one-time emphasis). */
  fresh: ReadonlySet<string>;
}>({
  direction: "top-to-bottom",
  related: new Set(),
  highlightedId: null,
  setFocusedId: () => {},
  reveal: () => {},
  choose: () => {},
  selectedId: null,
  kept: new Set(),
  fresh: new Set(),
});

/** Further than this, a press on a node was a drag that panned the map. */
const CLICK_SLOP = 4;

/** Row 1 and row 2 of a node: icon and title, then the state line and the reward. */
export function NodeText({
  icon,
  title,
  stateLine,
  state,
  rewardLine,
}: {
  icon: ReactNode;
  title: string;
  stateLine: string;
  state: string;
  rewardLine: string;
}) {
  return (
    <>
      <span className="node-head">
        {icon}
        <span className="skill-node-name">{title}</span>
      </span>
      <span className="node-foot">
        <span className="node-state" data-state={state}>
          {stateLine}
        </span>
        <span className="node-reward">{rewardLine}</span>
      </span>
    </>
  );
}

export function NodeFrame({
  id,
  testId,
  className,
  height,
  box,
  prerequisiteBoxes,
  href,
  title,
  children,
}: {
  id: string;
  testId: string;
  className: string;
  height: number;
  box: Box;
  prerequisiteBoxes: Box[];
  href: string | null;
  /** The full name, as a tooltip. */
  title: string;
  /** The node's text and icon: the button's name is exactly what shows. */
  children: ReactNode;
}) {
  const { direction, related, highlightedId, setFocusedId, reveal, choose, selectedId, kept, fresh } =
    useContext(MapContext);
  const down = direction === "top-to-bottom";
  const pressAt = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  return (
    <div
      data-testid={testId}
      data-related={related.has(id) ? true : undefined}
      data-highlighted={highlightedId === id ? true : undefined}
      data-new={fresh.has(id) ? true : undefined}
      data-selected={selectedId === id ? true : undefined}
      data-dimmed={selectedId !== null && selectedId !== id && !kept.has(id) ? true : undefined}
      data-chain={selectedId !== null && selectedId !== id && kept.has(id) ? true : undefined}
      className={className}
      style={{ width: LAYOUT_NODE_WIDTH, height }}
    >
      <Handle
        type="target"
        position={down ? Position.Top : Position.Left}
        isConnectable={false}
      />
      <button
        type="button"
        className="node-button"
        data-select-id={id}
        aria-pressed={selectedId === id}
        title={title}
        onPointerDown={(event) => {
          pressAt.current = { x: event.clientX, y: event.clientY };
          moved.current = false;
        }}
        onPointerMove={(event) => {
          const start = pressAt.current;
          if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP) {
            moved.current = true;
          }
        }}
        onPointerUp={() => {
          pressAt.current = null;
        }}
        onPointerCancel={() => {
          pressAt.current = null;
          moved.current = false;
        }}
        onLostPointerCapture={() => {
          pressAt.current = null;
          moved.current = false;
        }}
        onFocus={(event: FocusEvent<HTMLButtonElement>) => {
          // Keyboard focus only: after a click, the highlight ends with the pointer.
          if (!event.target.matches(":focus-visible")) return;
          setFocusedId(id);
          reveal(box, prerequisiteBoxes, true);
        }}
        onBlur={() => setFocusedId((old) => (old === id ? null : old))}
        onClick={(event) => {
          // A drag that began here panned the map: it does not open the node. A
          // keyboard click (detail 0) is never part of a drag.
          if (event.detail !== 0 && moved.current) {
            moved.current = false;
            return;
          }
          moved.current = false;
          choose(id, href);
        }}
      >
        {children}
      </button>
      <Handle
        type="source"
        position={down ? Position.Bottom : Position.Right}
        isConnectable={false}
      />
    </div>
  );
}
