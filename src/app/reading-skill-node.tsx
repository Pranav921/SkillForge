"use client";

// A single, still Skill node on its own small canvas. Loaded lazily with the map's library.
import "@xyflow/react/dist/style.css";
import { ReactFlow, ReactFlowProvider, type Node } from "@xyflow/react";
import { SkillNode } from "./adventures/[adventureId]/tree/skill-node";

const nodeTypes = { skill: SkillNode };

export default function OneSkillNode({ node }: { node: Node }) {
  return (
    <ReactFlowProvider>
      <ReactFlow
        nodes={[node]}
        edges={[]}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
        nodesDraggable={false}
        nodesFocusable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={false}
        panOnScroll={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
        aria-label="A Skill node from the example tree"
      />
    </ReactFlowProvider>
  );
}
