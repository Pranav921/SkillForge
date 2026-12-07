"use client";

// The graph view. Loaded lazily by skill-tree-views.tsx, so the List view never
// downloads the graph library.
import "@xyflow/react/dist/style.css";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FocusEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import {
  BaseEdge,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useUpdateNodeInternals,
  useViewportStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { Expand, Maximize, Shrink, Target, Trophy, ZoomIn, ZoomOut } from "lucide-react";
import {
  BOSS_ID,
  LAYOUT_NODE_WIDTH as NODE_WIDTH,
  chooseDirection,
  layoutExtent,
  layoutSkillTree,
  nextStepView,
  noNextStepView,
  revealView,
  routeCurves,
  wholeTreeView,
  withClearance,
  type Box,
  type Direction,
  type RoutedEdge,
  type Size,
} from "@/domain/graph-layout";
import { CompletionKindLabel, ConqueredLabel, SkillStateLabel } from "../../skill-state";
import { TermTip } from "../../term-tip";
import type { GraphBoss, GraphSkill } from "./skill-tree-views";

type SkillNodeData = {
  skill: GraphSkill;
  href: string | null;
  box: Box;
  prerequisiteBoxes: Box[];
  /** The card's height in the layout; unset until every card has been measured. */
  height: number | undefined;
  direction: Direction;
  onMeasure: OnMeasure;
  onLockedChosen: (id: string) => void;
};
type BossNodeData = {
  boss: GraphBoss;
  box: Box;
  prerequisiteBoxes: Box[];
  height: number | undefined;
  direction: Direction;
  onMeasure: OnMeasure;
  onLockedChosen: (id: string) => void;
};
type OnMeasure = (id: string, height: number) => void;
type LineData = { route: RoutedEdge; direction: Direction };

/**
 * What the cards need for connection highlighting. A context, so a highlight changes
 * no node object and the library measures nothing again.
 */
const HighlightContext = createContext<{
  /** The cards at the other ends of the highlighted lines. */
  related: ReadonlySet<string>;
  setFocusedId: Dispatch<SetStateAction<string | null>>;
}>({ related: new Set(), setFocusedId: () => {} });

/** A card's highlight marks, and its keyboard focus reported to the graph. */
function useCardHighlight(id: string) {
  const { related, setFocusedId } = useContext(HighlightContext);
  return {
    "data-related": related.has(id) ? true : undefined,
    onFocus: (event: FocusEvent) => {
      // Keyboard focus only: after a click, the highlight ends with the pointer.
      if (event.target.matches(":focus-visible")) setFocusedId(id);
    },
    onBlur: () => setFocusedId((old) => (old === id ? null : old)),
  };
}

/** Where lines enter and leave a node. */
function handleSides(direction: Direction) {
  return direction === "top-to-bottom"
    ? { target: Position.Top, source: Position.Bottom }
    : { target: Position.Left, source: Position.Right };
}

/** Reduced motion gets static equivalents: the view jumps instead of gliding. */
function motionDuration() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 250;
}

/**
 * Reports a card's natural height (its content and borders, at zoom 1) now and whenever
 * it changes. The returned ref goes on the card's content, which is never stretched.
 */
function useCardHeight(id: string, onMeasure: OnMeasure) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const content = ref.current;
    const card = content?.parentElement;
    if (!content || !card) return;
    const observer = new ResizeObserver(([entry]) => {
      const { borderTopWidth, borderBottomWidth } = getComputedStyle(card);
      const borders = parseFloat(borderTopWidth) + parseFloat(borderBottomWidth);
      onMeasure(id, Math.ceil(entry.borderBoxSize[0].blockSize + borders));
    });
    observer.observe(content, { box: "border-box" });
    return () => observer.disconnect();
  }, [id, onMeasure]);
  return ref;
}

/**
 * Moves the view so that a card is visible and, when the keyboard selected it, its
 * Prerequisites too.
 */
function useReveal(box: Box, prerequisiteBoxes: Box[]) {
  const { getViewport, setViewport } = useReactFlow();
  return (node: Element, byKeyboard: boolean) => {
    const pane = node.closest<HTMLElement>(".react-flow");
    const wrap = pane?.closest<HTMLElement>(".skill-graph-wrap");
    if (!pane || !wrap) return;
    // The browser may have scrolled the clipped pane to reveal the focus.
    for (const el of [pane, ...pane.querySelectorAll<HTMLElement>(".react-flow__renderer")]) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
    const view = revealView(
      box,
      byKeyboard ? prerequisiteBoxes : [],
      { width: pane.clientWidth, height: pane.clientHeight },
      getViewport(),
      controlBoxes(wrap, pane),
    );
    if (view) void setViewport(view, { duration: motionDuration() });
  };
}

function SkillNode({ data }: NodeProps<Node<SkillNodeData>>) {
  const { skill, href, height, direction, onMeasure, onLockedChosen } = data;
  const contentRef = useCardHeight(skill.id, onMeasure);
  const sides = handleSides(direction);
  const revealCard = useReveal(data.box, data.prerequisiteBoxes);
  const ref = useRef<HTMLDivElement>(null);
  const stateText =
    skill.state === "locked" ? "Locked" : skill.state === "available" ? "Available" : "Completed";
  const label = `${skill.name}, ${stateText}, Tier ${skill.tier}, ${skill.xp} XP`;

  const highlight = useCardHighlight(skill.id);
  /** True while a mouse or pen button that went down on this card is held. */
  const pressed = useRef(false);
  /** A press focused the card, so a click (not a drag) still has to reveal it. */
  const revealOnClick = useRef(false);
  const onPointerDown = () => {
    pressed.current = true;
    revealOnClick.current = false;
    const release = () => {
      pressed.current = false;
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  };

  // Focus on a Skill moves the graph so the Skill is visible.
  const reveal = (byKeyboard: boolean) => {
    if (ref.current) revealCard(ref.current, byKeyboard);
  };

  const name = href ? (
    <Link href={href} aria-label={label} className="skill-node-name">
      {skill.name}
    </Link>
  ) : (
    <button
      type="button"
      aria-label={label}
      className="skill-node-name"
      onClick={() => onLockedChosen(skill.id)}
    >
      {skill.name}
    </button>
  );
  return (
    <div
      ref={ref}
      data-testid={`skill-node-${skill.id}`}
      className={`skill-node skill-node-${skill.state}`}
      style={{ width: NODE_WIDTH, minHeight: height }}
      {...highlight}
      onPointerDown={onPointerDown}
      onFocus={(event) => {
        highlight.onFocus(event);
        // Panning during a press would move the card away from a drag that starts here.
        if (pressed.current) revealOnClick.current = true;
        else reveal(event.target.matches(":focus-visible"));
      }}
      onClick={(event) => {
        // A click with no pointer press count came from the keyboard.
        if (event.detail === 0) reveal(true);
        else if (revealOnClick.current) reveal(false);
        revealOnClick.current = false;
      }}
    >
      <Handle type="target" position={sides.target} isConnectable={false} />
      <div ref={contentRef} className="skill-node-content">
        {name}
        <div className="skill-node-meta">
          <span className="skill-node-status">
            <SkillStateLabel state={skill.state} />
            {skill.completionKind && <CompletionKindLabel kind={skill.completionKind} />}
          </span>
          <span className="skill-node-reward">
            Tier {skill.tier} · <strong>{skill.xp} XP</strong>
          </span>
        </div>
      </div>
      <Handle type="source" position={sides.source} isConnectable={false} />
    </div>
  );
}

function BossNode({ data }: NodeProps<Node<BossNodeData>>) {
  const contentRef = useCardHeight(BOSS_ID, data.onMeasure);
  const highlight = useCardHighlight(BOSS_ID);
  const reveal = useReveal(data.box, data.prerequisiteBoxes);
  const name = (
    <>
      <Trophy aria-hidden="true" size={18} className="mr-1 inline align-text-bottom" />
      Boss Quest: {data.boss.name}
    </>
  );
  return (
    <div
      data-testid="boss-node"
      className={`boss-node boss-node-${data.boss.state}`}
      style={{ width: NODE_WIDTH, minHeight: data.height }}
      {...highlight}
      onFocus={(event) => {
        highlight.onFocus(event);
        if (event.target.matches(":focus-visible")) reveal(event.currentTarget, true);
      }}
    >
      <Handle type="target" position={handleSides(data.direction).target} isConnectable={false} />
      <div ref={contentRef} className="skill-node-content">
        {data.boss.state === "locked" ? (
          // Like a Locked Skill: the name's button covers the card and explains why.
          <button
            type="button"
            aria-label={`Boss Quest: ${data.boss.name}, Locked`}
            className="skill-node-name boss-node-name"
            onClick={() => data.onLockedChosen(BOSS_ID)}
          >
            {name}
          </button>
        ) : (
          <div className="skill-node-name boss-node-name">{name}</div>
        )}
        <div className="skill-node-meta">
          {data.boss.conquered ? (
            <ConqueredLabel />
          ) : (
            <SkillStateLabel state={data.boss.state} />
          )}
          {data.boss.href && (
            <Link href={data.boss.href} className="btn btn-secondary boss-node-play">
              {data.boss.conquered ? "View the Boss Quest" : "Play the Boss Quest"}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

const nodeTypes = { skill: SkillNode, boss: BossNode };

/** A Prerequisite or Boss Quest line, drawn between the points the layout gave it. */
function RoutedLine({ id, markerEnd, data }: EdgeProps<Edge<LineData>>) {
  const { route, direction } = data!;
  const path = [
    `M ${route.source.x},${route.source.y}`,
    ...routeCurves(route, direction).map(
      ([, a, b, end]) => `C ${a.x},${a.y} ${b.x},${b.y} ${end.x},${end.y}`,
    ),
  ].join(" ");
  return <BaseEdge id={id} path={path} markerEnd={markerEnd} />;
}

const edgeTypes = { routed: RoutedLine };

/** The arrangement for this tree, with its measured cards, in a window of this size. */
function windowDirection(skills: GraphSkill[], heights: Map<string, number>, size: Size) {
  const extent = (d: Direction) => layoutExtent(layoutSkillTree(skills, d, heights));
  return chooseDirection(
    { "top-to-bottom": extent("top-to-bottom"), "left-to-right": extent("left-to-right") },
    size,
  );
}

function windowSizeNow(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

const COVERS = ".graph-controls, .graph-legend";

/** The parts of the canvas under the controls and (in full screen) the legend. */
function controlBoxes(wrap: HTMLElement, canvas: HTMLElement): Box[] {
  const c = canvas.getBoundingClientRect();
  return [...wrap.querySelectorAll(COVERS)].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - c.left, y: r.top - c.top, width: r.width, height: r.height };
  });
}

/** The least canvas height an opening view is fitted to (the canvas's own minimum). */
const MIN_OPENING_HEIGHT = 384;

function Legend({
  className = "graph-legend",
  terms = false,
}: {
  className?: string;
  /** Also explain Tier, Verified and Self-reported (the page's legend). */
  terms?: boolean;
}) {
  return (
    <ul className={className} aria-label="Legend">
      <li>
        <SkillStateLabel state="locked" />{" "}
        <span className="graph-sr-only">Finish its Prerequisites first</span>
      </li>
      <li>
        <SkillStateLabel state="available" />{" "}
        <span className="graph-sr-only">Ready to start</span>
      </li>
      <li>
        <SkillStateLabel state="completed" /> <span className="graph-sr-only">Done</span>
      </li>
      {terms && (
        <>
          {/* Set apart from the states: these are buttons that explain words. */}
          <li className="graph-legend-terms">
            <TermTip term="Tier" className="term-chip" above>
              Tier
            </TermTip>
          </li>
          <li>
            <TermTip term="Verified" className="term-chip" above>
              <CompletionKindLabel kind="verified" />
            </TermTip>
          </li>
          <li>
            <TermTip term="Self-reported" className="term-chip" above>
              <CompletionKindLabel kind="self_reported" />
            </TermTip>
          </li>
        </>
      )}
    </ul>
  );
}

/**
 * The Skills to show on opening: the Available Skills and the Skills they unlock,
 * or the Boss Quest. Narrower sets follow when the first does not fit the canvas.
 */
function focusCandidates(skills: GraphSkill[], boss: GraphBoss, nextId: string | undefined) {
  const available = skills.filter((s) => s.state === "available");
  if (available.length === 0) return boss.state === "available" ? [[BOSS_ID]] : [];
  // The Skills that become Available once these are Completed.
  const unlocked = (from: GraphSkill[]) => {
    const ids = new Set(from.map((s) => s.id));
    const done = new Set(skills.filter((s) => s.state === "completed").map((s) => s.id));
    const out = new Set(ids);
    for (const s of skills) {
      if (s.state !== "locked") continue;
      const needsThese = s.prerequisites.some((p) => ids.has(p));
      if (needsThese && s.prerequisites.every((p) => ids.has(p) || done.has(p))) out.add(s.id);
    }
    return [...out];
  };
  const next = skills.filter((s) => s.id === (nextId ?? available[0].id));
  return [
    unlocked(available),
    available.map((s) => s.id),
    unlocked(next),
    next.map((s) => s.id),
  ];
}

/** Space between the Locked Skill message and the top of the canvas or the window. */
const MESSAGE_GAP = 8;
/** The space below it is larger, to clear the library's credit in the corner. */
const MESSAGE_BOTTOM_GAP = 24;

/**
 * The Locked Skill message, over the canvas so showing it moves nothing. It sits at the
 * bottom of the part of the canvas that is in the window, or at the top of that part
 * when the bottom would cover the chosen Skill.
 */
function LockedMessage({ nodeId, children }: { nodeId: string; children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // Rendered again, and so placed again, when the view or the canvas size changes.
  useViewportStore((s) => `${s.transform} ${s.width} ${s.height}`);
  useLayoutEffect(() => {
    const message = ref.current;
    const canvas = message?.parentElement;
    if (!message || !canvas) return;
    const c = canvas.getBoundingClientRect();
    // Below the controls and any legend over the canvas.
    const covered = [...(canvas.parentElement?.querySelectorAll(COVERS) ?? [])].map(
      (el) => el.getBoundingClientRect().bottom - c.top,
    );
    const top = Math.max(-c.top, 0, ...covered) + MESSAGE_GAP;
    const bottom = Math.min(c.height, window.innerHeight - c.top) - MESSAGE_BOTTOM_GAP;
    message.style.top = `${Math.max(bottom - message.offsetHeight, top)}px`;
    const m = message.getBoundingClientRect();
    const n = canvas
      .querySelector(
        `[data-testid="${nodeId === BOSS_ID ? "boss-node" : `skill-node-${nodeId}`}"]`,
      )
      ?.getBoundingClientRect();
    if (n && n.left < m.right && m.left < n.right && n.top < m.bottom && m.top < n.bottom) {
      message.style.top = `${top}px`;
    }
  });
  return (
    <p ref={ref} data-testid="locked-prerequisites" role="status" className="locked-message">
      {children}
    </p>
  );
}

/** 6 px long and under 10 px wide at zoom 1: shorter than a line's straight end. */
const ARROW = { type: MarkerType.ArrowClosed, width: 16, height: 16 };

function SkillGraphCanvas({
  adventureId,
  adventureName,
  progress,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  legendSlot,
  readOnlyBase,
  embedded = false,
}: SkillGraphProps) {
  const [lockedId, setLockedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fullScreenButtonRef = useRef<HTMLButtonElement>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const scrollBeforeFullScreen = useRef(0);
  /** True once full screen is left; leaving the page while in full screen keeps it false. */
  const restoreScroll = useRef(false);
  /** Which view is worked out again when the canvas changes size. */
  const viewMode = useRef<"next" | "whole" | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { setViewport, zoomIn, zoomOut } = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();

  /** Each card's measured height, by node id. */
  const [heights, setHeights] = useState(() => new Map<string, number>());
  const onMeasure = useCallback<OnMeasure>((id, height) => {
    setHeights((old) => (old.get(id) === height ? old : new Map(old).set(id, height)));
  }, []);
  const measured = heights.has(BOSS_ID) && skills.every((s) => heights.has(s.id));
  /** False until the first view of the measured tree, so nothing visibly jumps. */
  const [shown, setShown] = useState(false);

  // This component only renders in the browser, so the window size is known.
  const [windowSize, setWindowSize] = useState(windowSizeNow);
  useEffect(() => {
    const onResize = () => setWindowSize(windowSizeNow());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const direction = useMemo(
    () => windowDirection(skills, heights, windowSize),
    [skills, heights, windowSize],
  );

  const { nodes, edges, boxes } = useMemo(() => {
    const layout = layoutSkillTree(skills, direction, heights);
    const byId = new Map(skills.map((s) => [s.id, s]));
    const boxes = new Map<string, Box>(
      [...layout.nodes, { id: BOSS_ID, ...layout.boss }].map((n) => [
        n.id,
        { x: n.x - NODE_WIDTH / 2, y: n.y, width: NODE_WIDTH, height: n.height },
      ]),
    );
    const position = (id: string) => ({ x: boxes.get(id)!.x, y: boxes.get(id)!.y });
    const boxesOf = (ids: string[]) => ids.flatMap((id) => boxes.get(id) ?? []);
    const nodes: Node[] = layout.nodes.map((n) => {
      const skill = byId.get(n.id)!;
      return {
        id: n.id,
        type: "skill",
        position: position(n.id),
        width: NODE_WIDTH,
        height: n.height,
        data: {
          skill,
          href: readOnlyBase
            ? `${readOnlyBase}/${skill.id}`
            : skill.state === "locked"
              ? null
              : `/adventures/${adventureId}/skills/${skill.id}`,
          box: boxes.get(n.id)!,
          prerequisiteBoxes: boxesOf(skill.prerequisites),
          height: measured ? n.height : undefined,
          direction,
          onMeasure,
          onLockedChosen: setLockedId,
        } satisfies SkillNodeData,
      };
    });
    nodes.push({
      id: BOSS_ID,
      type: "boss",
      position: position(BOSS_ID),
      width: NODE_WIDTH,
      height: layout.boss.height,
      data: {
        boss,
        box: boxes.get(BOSS_ID)!,
        prerequisiteBoxes: boxesOf(layout.bossEdges.map((e) => e.from)),
        height: measured ? layout.boss.height : undefined,
        direction,
        onMeasure,
        onLockedChosen: setLockedId,
      } satisfies BossNodeData,
    });
    const marker = { ...ARROW, color: "#6a77b0" };
    const litMarker = { ...ARROW, color: "#ffd36bcc" };
    const edges: Edge[] = [
      ...layout.prerequisiteEdges.map((e) => ({ ...e, id: `prereq:${e.from}:${e.to}` })),
      ...layout.bossEdges.map((e) => ({ ...e, id: `boss:${e.from}` })),
    ].map((e) => {
      const lit = byId.get(e.from)?.state === "completed";
      return {
        id: e.id,
        type: "routed",
        source: e.from,
        target: e.to,
        // Otherwise the library names a line with its Skills' ids.
        ariaLabel: `${byId.get(e.from)!.name} to ${byId.get(e.to)?.name ?? "Boss Quest"}`,
        markerEnd: lit ? litMarker : marker,
        className: lit ? "edge-lit" : undefined,
        data: { route: e, direction } satisfies LineData,
      };
    });
    return { nodes, edges, boxes };
  }, [adventureId, readOnlyBase, skills, boss, direction, heights, measured, onMeasure]);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  /** The card whose connections stand out: under the pointer, or else with focus. */
  const highlightedId = hoveredId ?? focusedId;
  // A page kept hidden after navigating away comes back with nothing highlighted.
  useEffect(
    () => () => {
      setHoveredId(null);
      setFocusedId(null);
    },
    [],
  );
  // Derived from the finished lines, so highlighting never lays the tree out again.
  const { shownEdges, related } = useMemo(() => {
    const related = new Set<string>();
    if (!highlightedId) return { shownEdges: edges, related };
    const shownEdges = edges.map((e): Edge => {
      if (e.source !== highlightedId && e.target !== highlightedId) {
        return { ...e, className: `${e.className ?? ""} edge-faded` };
      }
      related.add(e.source === highlightedId ? e.target : e.source);
      const color = e.className === "edge-lit" ? "#ffd36b" : "#9fb0ff";
      return {
        ...e,
        className: `${e.className ?? ""} edge-highlight`,
        markerEnd: { ...ARROW, color },
        zIndex: 1,
      };
    });
    return { shownEdges, related };
  }, [edges, highlightedId]);
  const highlight = useMemo(() => ({ related, setFocusedId }), [related]);

  // The handles move when the arrangement changes, so the library measures them again.
  useEffect(() => {
    updateNodeInternals(nodes.map((n) => n.id));
  }, [nodes, updateNodeInternals]);

  /** Shows a view worked out from the canvas as it measures now. */
  const showView = (mode: "next" | "whole", duration: number) => {
    viewMode.current = mode;
    const container = containerRef.current;
    const wrap = wrapRef.current;
    if (!container || !wrap) return;
    const canvas = { width: container.clientWidth, height: container.clientHeight };
    const covered = controlBoxes(wrap, container).map((box) => withClearance(box, canvas));
    const tree = [...boxes.values()];
    const candidates = hasNextStep
      ? focusCandidates(skills, boss, nextSkillId).map((ids) => ids.map((id) => boxes.get(id)!))
      : [];
    const levelStarts = tree.map((b) => (direction === "top-to-bottom" ? b.y : b.x));
    let view;
    if (mode === "whole") view = wholeTreeView(tree, canvas, covered);
    else if (candidates.length > 0) {
      view = nextStepView(candidates, canvas, direction, levelStarts, { covered, tree });
    } else {
      // With no next step (the Adventure is conquered), the opening view fits the part
      // of the canvas that is in the window.
      const inWindow = window.innerHeight - container.getBoundingClientRect().top;
      const height = Math.min(canvas.height, Math.max(inWindow, MIN_OPENING_HEIGHT));
      view = noNextStepView(tree, { ...canvas, height }, direction, levelStarts, covered);
    }
    void setViewport(view, { duration });
    setShown(true);
  };
  /** In the page view the whole canvas is also brought into the window. */
  const showWholeTree = () => {
    showView("whole", motionDuration());
    if (!fullScreen) {
      containerRef.current?.scrollIntoView({
        block: "nearest",
        behavior: motionDuration() ? "smooth" : "instant",
      });
    }
  };
  const showViewRef = useRef(showView);
  useEffect(() => {
    showViewRef.current = showView;
  });
  // The view is worked out again whenever the canvas changes size (on opening, entering
  // or leaving full screen and resizing the window) or the layout changes.
  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !measured || !container) return;
    // An observer reports the size once on starting, which gives the opening view.
    const observer = new ResizeObserver(() => {
      // An embedded graph opens on a phone with the whole tree, so no card is cut off.
      const opening = embedded && window.innerWidth <= 640 ? "whole" : "next";
      showViewRef.current(viewMode.current ?? opening, 0);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [ready, measured, boxes, embedded]);

  // Full screen is a fixed overlay over the window, so it works without the browser
  // Fullscreen API.
  const changeFullScreen = (next: boolean) => {
    if (next) scrollBeforeFullScreen.current = window.scrollY;
    restoreScroll.current = !next;
    setFullScreen(next);
    if (!next) fullScreenButtonRef.current?.focus({ preventScroll: true });
  };
  const changeFullScreenRef = useRef(changeFullScreen);
  useEffect(() => {
    changeFullScreenRef.current = changeFullScreen;
  });
  useEffect(() => {
    if (!fullScreen) return;
    // The page behind does not scroll while the graph fills the window.
    const { documentElement: html, body } = document;
    const previous = [html.style.overflow, body.style.overflow];
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    // Everything outside the overlay is inert, so focus cannot reach what it covers.
    const wrap = wrapRef.current;
    const madeInert: Element[] = [];
    for (let el: Element | null = wrap; el && el !== body; el = el.parentElement) {
      for (const sibling of Array.from(el.parentElement?.children ?? [])) {
        if (sibling === el || sibling.hasAttribute("inert")) continue;
        sibling.setAttribute("inert", "");
        madeInert.push(sibling);
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") changeFullScreenRef.current(false);
      if (event.key !== "Tab" || !wrap) return;
      // Tab and Shift+Tab cycle inside the overlay instead of leaving the page.
      const items = [
        ...wrap.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!wrap.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      for (const el of madeInert) el.removeAttribute("inert");
      html.style.overflow = previous[0];
      body.style.overflow = previous[1];
      // The overlay took the graph out of the page, which can move the scroll position.
      // A page opened from inside full screen keeps its own position.
      if (restoreScroll.current) {
        window.scrollTo({ top: scrollBeforeFullScreen.current, behavior: "instant" });
      }
    };
  }, [fullScreen]);

  /** In the page, an embedded graph leaves drags and the wheel to the page. */
  const pageGestures = embedded && !fullScreen;

  const locked = lockedId ? skills.find((s) => s.id === lockedId) : null;
  const remaining = locked
    ? locked.prerequisites
        .map((p) => skills.find((s) => s.id === p))
        .filter((p): p is GraphSkill => !!p && p.state !== "completed")
    : [];

  return (
    <div
      ref={wrapRef}
      className={fullScreen ? "skill-graph-wrap skill-graph-fullscreen" : "skill-graph-wrap"}
    >
      {/* In the page the legend sits beside the view toggle; in full screen, here. */}
      {fullScreen ? (
        <div className="graph-legend graph-where">
          <p>
            <strong>{adventureName}</strong>{" "}
            <span>{progress}</span>
          </p>
          <Legend className="graph-legend-list" />
        </div>
      ) : (
        legendSlot && createPortal(<Legend terms />, legendSlot)
      )}
      <div
        ref={containerRef}
        data-testid="skill-graph"
        className={shown ? "skill-graph" : "skill-graph skill-graph-pending"}
      >
        <div role="group" aria-label="Graph view controls" className="graph-controls">
          <button
            type="button"
            className="btn"
            title="Zoom in"
            onClick={() => void zoomIn({ duration: motionDuration() })}
          >
            <ZoomIn aria-hidden="true" size={16} />
            <span className="graph-sr-only">Zoom in</span>
          </button>
          <button
            type="button"
            className="btn"
            title="Zoom out"
            onClick={() => void zoomOut({ duration: motionDuration() })}
          >
            <ZoomOut aria-hidden="true" size={16} />
            <span className="graph-sr-only">Zoom out</span>
          </button>
          <span aria-hidden="true" className="graph-controls-divider" />
          <button type="button" className="btn" onClick={showWholeTree}>
            <Maximize aria-hidden="true" size={16} />
            <span className="graph-btn-label">Show whole tree</span>
          </button>
          {hasNextStep && (
            <button
              type="button"
              className="btn"
              onClick={() => showView("next", motionDuration())}
            >
              <Target aria-hidden="true" size={16} />
              <span className="graph-btn-label">Back to next step</span>
            </button>
          )}
          <button
            ref={fullScreenButtonRef}
            type="button"
            className="btn"
            onClick={() => changeFullScreen(!fullScreen)}
          >
            {fullScreen ? (
              <Shrink aria-hidden="true" size={16} />
            ) : (
              <Expand aria-hidden="true" size={16} />
            )}
            <span className="graph-btn-label">
              {fullScreen ? "Exit full screen" : "Full screen"}
            </span>
          </button>
        </div>
        <HighlightContext.Provider value={highlight}>
          <ReactFlow
            nodes={nodes}
            edges={shownEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={() => setReady(true)}
            onNodeMouseEnter={(_, node) => {
              // A touch screen has no hover: its emulated one would stay after a tap.
              if (!window.matchMedia("(hover: none)").matches) setHoveredId(node.id);
            }}
            onNodeMouseLeave={() => setHoveredId(null)}
            nodesDraggable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            aria-label="Skill Tree graph"
            nodesConnectable={false}
            panOnDrag={!pageGestures}
            zoomOnScroll={!pageGestures}
            // In the page view the wheel scrolls the page; zoom uses the controls, pinch
            // or Ctrl+wheel. In full screen the wheel may zoom.
            preventScrolling={fullScreen}
            minZoom={0.1}
            maxZoom={2}
          />
        </HighlightContext.Provider>
        {locked && (
          <LockedMessage nodeId={locked.id}>
            {locked.name} needs first: {remaining.map((p) => p.name).join(" · ")}
          </LockedMessage>
        )}
        {lockedId === BOSS_ID && boss.state === "locked" && (
          <LockedMessage nodeId={BOSS_ID}>
            Boss Quest: every Skill must be Completed first.
          </LockedMessage>
        )}
      </div>
    </div>
  );
}

interface SkillGraphProps {
  adventureId: string;
  /** The read-only example: every Skill, Locked too, links under this path. */
  readOnlyBase?: string;
  adventureName: string;
  /** Shown in full screen, where the header is covered. */
  progress: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  /** False when nothing is left to do: the Adventure is conquered. */
  hasNextStep: boolean;
  /** Where the legend goes in the page view. */
  legendSlot: HTMLElement | null;
  /** A preview inside a longer page: no drag panning or wheel zoom outside full screen. */
  embedded?: boolean;
}

export default function SkillGraph(props: SkillGraphProps) {
  return (
    <ReactFlowProvider>
      <SkillGraphCanvas {...props} />
    </ReactFlowProvider>
  );
}
