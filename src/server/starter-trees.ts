import {
  sampleGitBasics,
  sampleGitBasicsMeta,
} from "@/domain/content/sample-starter-tree";
import { chessBasics, chessBasicsMeta } from "@/domain/content/chess-starter-tree";
import { guitarBasics, guitarBasicsMeta } from "@/domain/content/guitar-starter-tree";
import { pythonBasics, pythonBasicsMeta } from "@/domain/content/python-starter-tree";
import type { StarterTreeFile } from "@/domain/content/schemas";
import { loadStarterTree } from "@/domain/content/starter-tree";
import type { Violation } from "@/domain/content/validation";

export type StartingDifficulty = "Beginner" | "Intermediate" | "Advanced";

interface StarterTreeEntry {
  id: string;
  title: string;
  startingDifficulty: StartingDifficulty;
  /** One sentence on what the tree teaches, shown in the catalog. */
  description: string;
  raw: unknown;
}

function entryOf(
  id: string,
  meta: { title: string; level: StartingDifficulty },
  description: string,
  raw: unknown,
): StarterTreeEntry {
  return { id, title: meta.title, startingDifficulty: meta.level, description, raw };
}

/** The Starter Trees this build offers: the catalog. */
const REGISTRY: StarterTreeEntry[] = [
  entryOf(
    "python-basics",
    pythonBasicsMeta,
    "Write Python programs with variables, decisions, loops, functions and files.",
    pythonBasics,
  ),
  entryOf(
    "chess-basics",
    chessBasicsMeta,
    "Learn the rules of chess, then basic tactics, opening principles, checkmates and endgames.",
    chessBasics,
  ),
  entryOf(
    "guitar-basics",
    guitarBasicsMeta,
    "Tune your guitar, play open chords and strumming patterns, and pick a melody from tab.",
    guitarBasics,
  ),
];

/**
 * The sample tree is not part of the catalog. It can still be started by id,
 * so tests can use it, and it is listed when SKILLFORGE_OFFER_SAMPLE=1 is set
 * outside production (the browser tests' server).
 */
const SAMPLE_ENTRY = entryOf(
  "sample-git-basics",
  sampleGitBasicsMeta,
  "Track your work with Git: commits, history, branches, merges and remotes.",
  sampleGitBasics,
);

export interface LoadedStarterTree {
  id: string;
  title: string;
  startingDifficulty: StartingDifficulty;
  description: string;
  tree: StarterTreeFile;
}

export type LoadStarterTreeResult =
  | { ok: true; value: LoadedStarterTree }
  | { ok: false; id: string; violations: Violation[] };

function load(entry: StarterTreeEntry): LoadStarterTreeResult {
  const loaded = loadStarterTree(entry.raw);
  if (!loaded.ok) {
    return { ok: false, id: entry.id, violations: loaded.violations };
  }
  return {
    ok: true,
    value: {
      id: entry.id,
      title: entry.title,
      startingDifficulty: entry.startingDifficulty,
      description: entry.description,
      tree: loaded.tree,
    },
  };
}

/** Every registered Starter Tree, each loaded through the production loader. */
export function loadAllStarterTrees(): LoadStarterTreeResult[] {
  const offerSample =
    process.env.SKILLFORGE_OFFER_SAMPLE === "1" &&
    process.env.NODE_ENV !== "production";
  return (offerSample ? [...REGISTRY, SAMPLE_ENTRY] : REGISTRY).map(load);
}

/** Returns undefined when no Starter Tree has this id. */
export function loadStarterTreeById(
  id: string,
): LoadStarterTreeResult | undefined {
  const entry = [...REGISTRY, SAMPLE_ENTRY].find((e) => e.id === id);
  return entry ? load(entry) : undefined;
}
