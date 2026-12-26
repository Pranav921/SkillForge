"use client";

import { useCallback, useRef, useState } from "react";
import { Inspector } from "./adventures/[adventureId]/tree/inspector";
import { useInspectorClose } from "./adventures/[adventureId]/tree/use-inspector-close";
import { SkillList } from "./adventures/[adventureId]/tree/skill-list";
import { PHONE_QUERY, useMedia } from "./adventures/[adventureId]/tree/use-media";
import { SkillGraph, type GraphBoss, type GraphSkill } from "./adventures/[adventureId]/skill-tree-views";
import { DEMO_SKILL_BASE } from "./demo/example";

/**
 * The landing page's live example tree: the real map (the List on phones), read-only. Both
 * are in the server's HTML and CSS shows one, so the band never changes height while the
 * graph library loads. Selecting a Skill opens the same read-only inspector as the demo.
 */
export function LandingTree({
  skills,
  boss,
  nextSkillId,
}: {
  skills: GraphSkill[];
  boss: GraphBoss;
  nextSkillId: string | undefined;
}) {
  const phone = useMedia(PHONE_QUERY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const band = useRef<HTMLDivElement>(null);
  const clear = useCallback(() => setSelectedId(null), []);
  const close = useInspectorClose(band, selectedId, clear);
  const select = useCallback((id: string) => setSelectedId(id), []);
  const onSelect = useCallback(
    (id: string | null) => (id === null ? close() : setSelectedId(id)),
    [close],
  );

  return (
    <div
      className="tree-body landing-band"
      ref={band}
      data-inspector={selectedId ? "open" : undefined}
    >
      <div className="tree-list landing-list">
        <SkillList
          skills={skills}
          boss={boss}
          nextSkillId={nextSkillId}
          hasNextStep
          selectedId={selectedId}
          onSelect={select}
        />
      </div>
      {/* The map is mounted only above the phone width. It can mount during hydration, before
          the media query removes it on a phone, so the phone's List stays in the HTML and the
          band keeps its height either way. */}
      {!phone && (
        <div className="tree-map landing-map">
          <SkillGraph
            embedded
            adventureId="demo"
            readOnlyBase={DEMO_SKILL_BASE}
            skills={skills}
            boss={boss}
            nextSkillId={nextSkillId}
            hasNextStep
            selectedId={selectedId}
            onSelect={onSelect}
          />
        </div>
      )}
      {selectedId && (
        <Inspector
          selectedId={selectedId}
          skills={skills}
          boss={boss}
          nextSkillId={nextSkillId}
          hasNextStep
          adventureId="demo"
          readOnlyBase={DEMO_SKILL_BASE}
          onSelect={select}
          onClose={close}
        />
      )}
    </div>
  );
}
