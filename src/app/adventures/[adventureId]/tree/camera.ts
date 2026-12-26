"use client";

// The map's camera: the opening view, Fit, Next, zoom steps and revealing a node.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useReactFlow } from "@xyflow/react";
import {
  BOSS_ID,
  clampToTree,
  NEXT_STEP_MIN_ZOOM,
  nextStepView,
  noNextStepView,
  revealView,
  wholeTreeView,
  withClearance,
  type Box,
  type Direction,
  type View,
} from "@/domain/graph-layout";
import { directUnlocks, prerequisiteChain } from "@/domain/skill-path";
import { focusCandidates } from "./focus";
import type { GraphBoss, GraphSkill } from "./view-model";

/** The camera glides this long; under reduced motion it jumps. */
export const CAMERA_MS = 320;
/** Node titles are 14 px at zoom 1; this keeps them at least 12 px on screen. */
export const MIN_TITLE_ZOOM = 12 / 14;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 2;
/** Controls and the key that float over the canvas carry this attribute. */
export const COVER_SELECTOR = "[data-map-cover]";

export function cameraDuration() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : CAMERA_MS;
}

/** The parts of the canvas under the controls, in canvas pixels. */
export function coveredBoxes(canvas: HTMLElement): Box[] {
  const c = canvas.getBoundingClientRect();
  // The inspector floats over the canvas from outside it, so the whole document is searched.
  return [...document.querySelectorAll(COVER_SELECTOR)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.left - c.left, y: r.top - c.top, width: r.width, height: r.height }));
}

type Mode = "opening" | "fit" | "next";

export function useCamera({
  containerRef,
  boxes,
  direction,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  bossRecommended,
  ready,
  embedded,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  boxes: Map<string, Box>;
  direction: Direction;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  hasNextStep: boolean;
  bossRecommended: boolean;
  /** The library has started. */
  ready: boolean;
  embedded: boolean;
}) {
  const { setViewport, getViewport, zoomIn, zoomOut, zoomTo } = useReactFlow();
  /** False until the first view, so nothing visibly jumps. */
  const [shown, setShown] = useState(false);
  const mode = useRef<Mode>("opening");
  const lastSize = useRef<{ width: number; height: number } | null>(null);
  /** True while a sidebar change is being followed: the view keeps its centre and zoom. */
  const keepCentre = useRef(false);
  /** The sidebar state and window size at the last canvas resize. */
  const lastFrame = useRef<{ sidebar: string | null; width: number; height: number } | null>(
    null,
  );
  /** True once the Learner has moved the camera other than by the opening or Fit. */
  const touched = useRef(false);

  const canvasSize = () => {
    const el = containerRef.current!;
    return { width: el.clientWidth, height: el.clientHeight };
  };
  const covered = () => {
    const canvas = canvasSize();
    return coveredBoxes(containerRef.current!).map((box) => withClearance(box, canvas));
  };

  const wholeView = (): View => {
    const canvas = canvasSize();
    return wholeTreeView([...boxes.values()], canvas, covered());
  };

  const openingView = (): View => {
    const canvas = canvasSize();
    const cover = covered();
    const tree = [...boxes.values()];
    // An embedded preview always opens whole inside its own box, so no node is cut off.
    const whole = wholeTreeView(tree, canvas, cover);
    if (whole.zoom >= MIN_TITLE_ZOOM || embedded) return whole;
    const levelStarts = tree.map((b) => (direction === "top-to-bottom" ? b.y : b.x));
    const candidates = hasNextStep
      ? focusCandidates(skills, boss, bossRecommended ? undefined : nextSkillId)
          .map((ids) => ids.flatMap((id) => boxes.get(id) ?? []))
          .filter((c) => c.length > 0)
      : [];
    if (candidates.length > 0) {
      const view = nextStepView(candidates, canvas, direction, levelStarts, {
        covered: cover,
        tree,
      });
      // The whole tree does not fit at a readable zoom: open at the readable floor,
      // centred on the next step and its Prerequisites.
      const target = bossRecommended ? undefined : skills.find((s) => s.id === nextSkillId);
      const focus = [
        boxes.get(bossRecommended ? BOSS_ID : (nextSkillId ?? "")),
        ...(target?.prerequisites.map((p) => boxes.get(p)) ?? []),
      ].filter((b): b is Box => !!b);
      if (focus.length === 0) return clampToTree(view, tree, canvas);
      const left = Math.min(...focus.map((b) => b.x));
      const right = Math.max(...focus.map((b) => b.x + b.width));
      const top = Math.min(...focus.map((b) => b.y));
      const bottom = Math.max(...focus.map((b) => b.y + b.height));
      const zoom = MIN_TITLE_ZOOM;
      // On an axis where the group is wider than the canvas, centre the Recommended next
      // Skill (or the Boss Quest) alone, so it is never cut off.
      const own = boxes.get(bossRecommended ? BOSS_ID : (nextSkillId ?? ""));
      const centreX =
        own && (right - left) * zoom > canvas.width ? own.x + own.width / 2 : (left + right) / 2;
      const centreY =
        own && (bottom - top) * zoom > canvas.height ? own.y + own.height / 2 : (top + bottom) / 2;
      return clampToTree(
        {
          zoom,
          x: canvas.width / 2 - centreX * zoom,
          y: canvas.height / 2 - centreY * zoom,
        },
        tree,
        canvas,
      );
    }
    const none = noNextStepView(tree, canvas, direction, levelStarts, cover);
    return none.zoom === whole.zoom ? none : clampToTree(none, tree, canvas);
  };

  const apply = (view: View, duration: number) => {
    void setViewport(view, { duration });
    setShown(true);
  };

  const show = (next: Mode, duration: number) => {
    if (!containerRef.current) return;
    mode.current = next;
    touched.current = false;
    keepCentre.current = false;
    apply(next === "fit" ? wholeView() : openingView(), duration);
  };

  /** Centres the Recommended next Skill (or the Boss Quest) in the canvas. */
  const goNext = () => {
    const target = boxes.get(bossRecommended ? BOSS_ID : (nextSkillId ?? ""));
    if (!target || !containerRef.current) return;
    mode.current = "next";
    touched.current = true;
    const canvas = canvasSize();
    const zoom = Math.min(1, Math.max(getViewport().zoom, NEXT_STEP_MIN_ZOOM));
    apply(
      clampToTree(
        {
          zoom,
          x: canvas.width / 2 - (target.x + target.width / 2) * zoom,
          y: canvas.height / 2 - (target.y + target.height / 2) * zoom,
        },
        [...boxes.values()],
        canvas,
      ),
      cameraDuration(),
    );
  };

  /** Moves the view so a node, and from the keyboard its Prerequisites, is visible. */
  const reveal = useCallback(
    (box: Box, prerequisiteBoxes: Box[], byKeyboard: boolean) => {
      const container = containerRef.current;
      if (!container) return;
      // The browser may have scrolled the clipped pane to reveal the focus.
      for (const el of container.querySelectorAll<HTMLElement>(
        ".react-flow, .react-flow__renderer",
      )) {
        el.scrollLeft = 0;
        el.scrollTop = 0;
      }
      // `revealView` keeps the ring clear by adding the controls' clearance itself.
      const view = revealView(
        box,
        byKeyboard ? prerequisiteBoxes : [],
        { width: container.clientWidth, height: container.clientHeight },
        getViewport(),
        coveredBoxes(container),
      );
      if (view) {
        touched.current = true;
        void setViewport(view, { duration: cameraDuration() });
      }
    },
    [containerRef, getViewport, setViewport],
  );

  /**
   * Brings a selected node and its chain (Prerequisites and unlocks) into view, clear of
   * the inspector and the controls; when they can't all fit, the node itself.
   */
  const revealSelection = useCallback(
    (id: string) => {
      const box = boxes.get(id);
      if (!box) return;
      const chain = [
        ...prerequisiteChain(skills, id).map((s) => s.id),
        ...directUnlocks(skills, id).map((s) => s.id),
      ];
      reveal(
        box,
        chain.flatMap((c) => boxes.get(c) ?? []),
        true,
      );
    },
    [boxes, skills, reveal],
  );

  const showRef = useRef(show);
  useEffect(() => {
    showRef.current = show;
  });
  // The opening view, once the canvas has a size; then the centre stays where it is when
  // the canvas changes size (the sidebar collapsing, the window resizing).
  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !container) return;
    const observer = new ResizeObserver(() => {
      const size = { width: container.clientWidth, height: container.clientHeight };
      if (size.width === 0 || size.height === 0) return;
      const previous = lastSize.current;
      lastSize.current = size;
      const sidebar = document.documentElement.getAttribute("data-sidebar");
      const win = { width: window.innerWidth, height: window.innerHeight };
      const was = lastFrame.current;
      lastFrame.current = { sidebar, ...win };
      // The sidebar collapsing or expanding in a window of the same size keeps the centre
      // and the zoom, touched or not.
      const sameWindow = !!was && was.width === win.width && was.height === win.height;
      if (!sameWindow) keepCentre.current = false;
      else if (was && was.sidebar !== sidebar) keepCentre.current = true;
      // An untouched view (the opening, or Fit) is worked out again for the new size (a
      // window resize), so it stays fitted while the page settles. Once the Learner has
      // moved the camera, a resize keeps its centre. The sidebar's change (which takes
      // several frames) keeps it too, until the window itself changes size.
      if (!previous || (!touched.current && !keepCentre.current)) {
        showRef.current(mode.current, 0);
        return;
      }
      const view = getViewport();
      void setViewport({
        ...view,
        x: view.x + (size.width - previous.width) / 2,
        y: view.y + (size.height - previous.height) / 2,
      });
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      // A new arrangement starts from its last mode.
      lastSize.current = null;
    };
  }, [ready, boxes, containerRef, getViewport, setViewport]);

  return {
    shown,
    fit: () => show("fit", cameraDuration()),
    goNext,
    reveal,
    revealSelection,
    /** The Learner moved the camera (a drag, a wheel turn, a pinch). */
    markTouched: () => {
      touched.current = true;
    },
    zoomIn: () => {
      touched.current = true;
      void zoomIn({ duration: cameraDuration() });
    },
    zoomOut: () => {
      touched.current = true;
      void zoomOut({ duration: cameraDuration() });
    },
    resetZoom: () => {
      touched.current = true;
      void zoomTo(1, { duration: cameraDuration() });
    },
  };
}
