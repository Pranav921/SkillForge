"use client";

import type { Node, NodeProps } from "@xyflow/react";
import { Trophy } from "lucide-react";
import { BOSS_ID } from "@/domain/graph-layout";
import { NodeFrame, NodeText } from "./node-frame";
import type { BossNodeData } from "./view-model";

export function BossNode({ data }: NodeProps<Node<BossNodeData>>) {
  const { boss, recommended, stateLine, rewardLine, box, prerequisiteBoxes } = data;
  const state = boss.conquered ? "conquered" : boss.state;
  // The state line already says "Boss Quest", so the title is the Boss Quest's name alone.
  const title = boss.name;
  return (
    <NodeFrame
      id={BOSS_ID}
      testId="boss-node"
      className={`boss-node boss-node-${state}${recommended ? " skill-node-recommended" : ""}`}
      height={box.height}
      box={box}
      prerequisiteBoxes={prerequisiteBoxes}
      href={boss.href ?? null}
      title={`Boss Quest: ${boss.name}`}
    >
      <NodeText
        icon={<Trophy aria-hidden="true" size={16} className="node-icon" />}
        title={title}
        stateLine={stateLine}
        state={state}
        rewardLine={rewardLine}
      />
    </NodeFrame>
  );
}
