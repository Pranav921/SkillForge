"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Inspector } from "./adventures/[adventureId]/tree/inspector";
import { buildTreeModel, type GraphBoss, type GraphSkill } from "./adventures/[adventureId]/tree/view-model";
import { DEMO_SKILL_BASE } from "./demo/example";

const NODE_BAND = "6.5rem";
/** The inspector's parts a label can sit beside, by the label's `data-part`. */
const PART_SELECTORS: Record<string, string> = {
  action: ".inspector-action",
  needs: "#inspector-preview-needs",
  unlocks: "#inspector-preview-unlocks",
};
const LABEL_GAP = 12; // the labels list's flex gap (0.75rem)

const OneNode = dynamic(() => import("./reading-skill-node"), {
  ssr: false,
  loading: () => <div aria-hidden="true" style={{ height: NODE_BAND }} />,
});

/**
 * One real Skill node (the map's own component) and its inspector, from the example tree, each
 * followed by the labels that explain it: a figure of two parts in a grid (two columns wide,
 * stacked on a phone).
 */
export function ReadingSkill({
  skills,
  boss,
  nextSkillId,
  sampleId,
  nodeLabels,
  inspectorLabels,
}: {
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
  sampleId: string;
  nodeLabels: ReactNode;
  inspectorLabels: ReactNode;
}) {
  const node = useMemo(() => {
    const { nodes } = buildTreeModel({
      adventureId: "demo",
      readOnlyBase: DEMO_SKILL_BASE,
      skills,
      boss,
      nextSkillId,
      hasNextStep: true,
      direction: "top-to-bottom",
    });
    const found = nodes.find((n) => n.id === sampleId)!;
    // A different test id: `skill-node-<id>` belongs to the live map alone.
    return {
      ...found,
      position: { x: 0, y: 0 },
      data: { ...found.data, testId: "reading-skill-node" },
    };
  }, [skills, boss, nextSkillId, sampleId]);

  const figure = useRef<HTMLDivElement>(null);

  // Wide: each inspector label is moved down (margin only, in flow) to sit beside its part,
  // from the parts' measured positions. Before this runs the labels stack at the column's top.
  useLayoutEffect(() => {
    const root = figure.current;
    if (!root) return;
    const list = root.querySelector<HTMLElement>(".landing-read-inspector-labels");
    if (!list) return;
    const wide = window.matchMedia("(min-width: 48rem)");
    const place = () => {
      const items = Array.from(list.querySelectorAll<HTMLElement>("li[data-part]"));
      for (const li of items) li.style.marginTop = "";
      if (!wide.matches) return;
      const base = list.getBoundingClientRect().top;
      let cursor = 0;
      for (const li of items) {
        const part = root.querySelector(PART_SELECTORS[li.dataset.part ?? ""] ?? "");
        const natural = li.getBoundingClientRect();
        const desired = part ? part.getBoundingClientRect().top - base : cursor;
        const top = Math.max(desired, cursor);
        li.style.marginTop = `${Math.max(0, top - cursor)}px`;
        cursor = top + natural.height + LABEL_GAP;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(root);
    const inspector = root.querySelector(".inspector");
    if (inspector) observer.observe(inspector);
    wide.addEventListener("change", place);
    return () => {
      observer.disconnect();
      wide.removeEventListener("change", place);
    };
  }, []);

  return (
    <div className="landing-read" ref={figure}>
      {/* Decorative: the inspector below it carries the same facts. */}
      <div className="landing-read-node" style={{ height: NODE_BAND }} inert aria-hidden="true">
        <OneNode node={node} />
      </div>
      <ul className="landing-read-labels">{nodeLabels}</ul>
      <Inspector
        preview
        selectedId={sampleId}
        skills={skills}
        boss={boss}
        nextSkillId={nextSkillId}
        hasNextStep
        adventureId="demo"
        readOnlyBase={DEMO_SKILL_BASE}
        onSelect={() => {}}
        onClose={() => {}}
      />
      <ul className="landing-read-labels landing-read-inspector-labels">{inspectorLabels}</ul>
    </div>
  );
}
