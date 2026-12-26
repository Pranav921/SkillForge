"use client";

// The Skill Tree map. Loaded lazily by skill-tree-views.tsx, so the List never downloads
// the graph library.
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BaseEdge,
  ReactFlow,
  ReactFlowProvider,
  useUpdateNodeInternals,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { directUnlocks, prerequisiteChain } from "@/domain/skill-path";
import {
  BOSS_ID,
  chooseDirection,
  layoutExtent,
  layoutSkillTree,
  routedPath,
  type Direction,
  type Size,
} from "@/domain/graph-layout";
import { BossNode } from "./boss-node";
import { MAX_ZOOM, MIN_ZOOM, useCamera } from "./camera";
import { MapControls, MapKey } from "./map-controls";
import { MapContext } from "./node-frame";
import { SkillNode } from "./skill-node";
import {
  buildTreeModel,
  finalSkillIds,
  type GraphBoss,
  type GraphSkill,
  type LineData,
} from "./view-model";

const nodeTypes = { skill: SkillNode, boss: BossNode };

/** A Prerequisite or Boss Quest line, drawn between the points the layout gave it. */
function RoutedLine({ id, data }: EdgeProps<Edge<LineData>>) {
  const { route, direction } = data!;
  return <BaseEdge id={id} path={routedPath(route, direction)} />;
}

const edgeTypes = { routed: RoutedLine };

function windowSizeNow(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

export interface SkillGraphProps {
  adventureId: string;
  /** The read-only example: every Skill, Locked too, links under this path. */
  readOnlyBase?: string;
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  /** False when nothing is left to do: the Adventure is conquered. */
  hasNextStep: boolean;
  /** A preview inside a longer page: no drag panning or wheel capture, no shortcuts. */
  embedded?: boolean;
  /** The selected Skill (or the Boss Quest), when the workspace has an inspector. */
  selectedId?: string | null;
  /** Choosing a node selects it; empty canvas selects nothing. Without it, nodes link. */
  onSelect?: (id: string | null) => void;
  /** Skills that just became Available: their border gets a one-time emphasis. */
  freshIds?: ReadonlySet<string>;
}

const NO_IDS: ReadonlySet<string> = new Set();

function SkillGraphCanvas({
  adventureId,
  readOnlyBase,
  skills,
  boss,
  nextSkillId,
  hasNextStep,
  embedded = false,
  selectedId = null,
  onSelect,
  freshIds = NO_IDS,
}: SkillGraphProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const updateNodeInternals = useUpdateNodeInternals();

  // This component only renders in the browser, so the window size is known.
  const [windowSize, setWindowSize] = useState(windowSizeNow);
  useEffect(() => {
    const onResize = () => setWindowSize(windowSizeNow());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const direction = useMemo<Direction>(() => {
    const extent = (d: Direction) => layoutExtent(layoutSkillTree(skills, d));
    return chooseDirection(
      { "top-to-bottom": extent("top-to-bottom"), "left-to-right": extent("left-to-right") },
      windowSize,
    );
  }, [skills, windowSize]);

  const { nodes, edges, boxes, bossRecommended } = useMemo(
    () =>
      buildTreeModel({ adventureId, readOnlyBase, skills, boss, nextSkillId, hasNextStep, direction }),
    [adventureId, readOnlyBase, skills, boss, nextSkillId, hasNextStep, direction],
  );

  const camera = useCamera({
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
  });

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  /** The node whose connections stand out: under the pointer, or else with focus. */
  const highlightedId = selectedId ? null : (hoveredId ?? focusedId);
  // Clicking a hovered node navigates away without a mouse-leave, and a kept-alive (hidden)
  // map must not show the old highlight when it comes back: clear both when it goes.
  useEffect(
    () => () => {
      setHoveredId(null);
      setFocusedId(null);
    },
    [],
  );
  // Derived from the finished lines, so highlighting never lays the tree out again.
  const selection = useMemo(() => {
    const kept = new Set<string>();
    const ancestors = new Set<string>();
    if (!selectedId || !boxes.has(selectedId)) return { selectedId: null, kept, ancestors };
    for (const s of prerequisiteChain(skills, selectedId)) ancestors.add(s.id);
    for (const s of directUnlocks(skills, selectedId)) kept.add(s.id);
    for (const id of ancestors) kept.add(id);
    kept.add(selectedId);
    // A Skill nothing else needs leads on to the Boss Quest (no line), so it stays at full strength.
    if (finalSkillIds(skills).includes(selectedId)) kept.add(BOSS_ID);
    return { selectedId, kept, ancestors };
  }, [selectedId, skills, boxes]);
  const { shownEdges, related } = useMemo(() => {
    const related = new Set<string>();
    if (selection.selectedId) {
      // The chain's lines and the lines to what the Skill unlocks stay at full strength.
      const inChain = (id: string) => id === selection.selectedId || selection.ancestors.has(id);
      const shownEdges = edges.map((e): Edge => {
        const keep =
          (inChain(e.source) && inChain(e.target)) ||
          (e.source === selection.selectedId && selection.kept.has(e.target));
        return keep
          ? { ...e, className: `${e.className ?? ""} edge-highlight`, zIndex: 1 }
          : { ...e, className: `${e.className ?? ""} edge-faded` };
      });
      return { shownEdges, related };
    }
    if (!highlightedId) return { shownEdges: edges, related };
    // A node with no line (the Boss Quest, the tree's end) has nothing to light: fading every
    // other line would only make the map harder to read.
    if (!edges.some((e) => e.source === highlightedId || e.target === highlightedId)) {
      return { shownEdges: edges, related };
    }
    const shownEdges = edges.map((e): Edge => {
      if (e.source !== highlightedId && e.target !== highlightedId) {
        return { ...e, className: `${e.className ?? ""} edge-faded` };
      }
      related.add(e.source === highlightedId ? e.target : e.source);
      return { ...e, className: `${e.className ?? ""} edge-highlight`, zIndex: 1 };
    });
    return { shownEdges, related };
  }, [edges, highlightedId, selection]);

  const context = useMemo(
    () => ({
      direction,
      related,
      highlightedId,
      setFocusedId,
      reveal: camera.reveal,
      selectedId: selection.selectedId,
      kept: selection.kept,
      fresh: freshIds,
      choose: (id: string, href: string | null) => {
        if (onSelect) {
          setHoveredId(null);
          onSelect(id);
        } else if (href) {
          setHoveredId(null);
          setFocusedId(null);
          router.push(href);
        }
      },
    }),
    [direction, related, highlightedId, camera.reveal, router, selection, onSelect, freshIds],
  );

  // A selection brings its chain into view once the inspector has taken its place (the
  // canvas may have resized), so wait two frames.
  const revealSelection = useRef(camera.revealSelection);
  useEffect(() => {
    revealSelection.current = camera.revealSelection;
  });
  const cameraShown = camera.shown;
  useEffect(() => {
    if (!selection.selectedId || !cameraShown) return;
    const id = selection.selectedId;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => revealSelection.current(id));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [selection.selectedId, cameraShown]);

  // The handles move when the arrangement changes, so the library measures them again.
  useEffect(() => {
    updateNodeInternals(nodes.map((n) => n.id));
  }, [nodes, updateNodeInternals]);

  return (
    <div className="skill-graph-wrap">
      <div
        ref={containerRef}
        data-testid="skill-graph"
        className={camera.shown ? "skill-graph" : "skill-graph skill-graph-pending"}
      >
        <MapContext.Provider value={context}>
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
            onPaneClick={() => onSelect?.(null)}
            // A gesture (not the camera's own moves, which carry no event) is the Learner's.
            onMoveStart={(event) => {
              if (event) camera.markTouched();
            }}
            nodesDraggable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            nodesConnectable={false}
            aria-label="Skill Tree map"
            // In a page the wheel and drags belong to the page. In the workspace the
            // wheel pans; pinch and Ctrl+wheel zoom.
            panOnDrag={!embedded}
            panOnScroll={!embedded}
            zoomOnScroll={false}
            preventScrolling={!embedded}
            proOptions={{ hideAttribution: true }}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
          />
        </MapContext.Provider>
      </div>
      {/* The canvas ends at the toolbar's top edge: nothing floats over the map. */}
      <div className="map-toolbar" data-testid="map-toolbar">
        <MapControls actions={camera} hasNextStep={hasNextStep} shortcuts={!embedded} />
        <div className="map-toolbar-end">
        <MapKey />
        <a
          href="https://reactflow.dev"
          target="_blank"
          rel="noreferrer"
          className="map-credit"
          style={{ color: "var(--muted)" }}
        >
          React Flow
        </a>
        </div>
      </div>
    </div>
  );
}

export default function SkillGraph(props: SkillGraphProps) {
  return (
    <ReactFlowProvider>
      <SkillGraphCanvas {...props} />
    </ReactFlowProvider>
  );
}
