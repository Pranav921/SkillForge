/** Home draws a miniature only for trees within this size; larger ones are never laid out during a request. */
export const MINIATURE_MAX_SKILLS = 40;

export function canDrawMiniature(skillCount: number): boolean {
  return skillCount <= MINIATURE_MAX_SKILLS;
}
