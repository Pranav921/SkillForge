/**
 * A Turbopack module definition: the module's id, then its factory function.
 * Matches only JavaScript modules of `@xyflow/react` and `@xyflow/system`, not
 * their own nested dependencies.
 */
const GRAPH_LIBRARY_MODULE =
  /"\[project\]\/node_modules\/@xyflow\/(?:react|system)\/(?:(?!node_modules\/)[^"\n])*\(ecmascript[^"\n]*",\s*\(\(__turbopack_context__\b/;

/**
 * Whether a script holds the graph library's code. A chunk path or module id
 * that a loader lists, or an import of the library, doesn't count.
 */
export function definesGraphLibrary(script: string): boolean {
  return GRAPH_LIBRARY_MODULE.test(script);
}
