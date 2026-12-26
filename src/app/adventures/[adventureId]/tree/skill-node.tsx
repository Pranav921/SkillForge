"use client";

import type { Node, NodeProps } from "@xyflow/react";
import { CircleCheck, CirclePlay, Lock } from "lucide-react";
import { NodeFrame, NodeText } from "./node-frame";
import type { SkillNodeData } from "./view-model";

export function SkillNode({ data }: NodeProps<Node<SkillNodeData>>) {
  const { skill, href, recommended, stateLine, rewardLine, box, prerequisiteBoxes, testId } = data;
  const Icon =
    skill.state === "locked" ? Lock : skill.state === "completed" ? CircleCheck : CirclePlay;
  return (
    <NodeFrame
      id={skill.id}
      testId={testId ?? `skill-node-${skill.id}`}
      className={`skill-node skill-node-${skill.state}${recommended ? " skill-node-recommended" : ""}`}
      height={box.height}
      box={box}
      prerequisiteBoxes={prerequisiteBoxes}
      href={href}
      title={skill.name}
    >
      <NodeText
        icon={<Icon aria-hidden="true" size={16} className="node-icon" />}
        title={skill.name}
        stateLine={stateLine}
        state={skill.state}
        rewardLine={rewardLine}
      />
    </NodeFrame>
  );
}
