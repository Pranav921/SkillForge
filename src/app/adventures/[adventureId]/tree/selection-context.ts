"use client";

import { createContext, useContext } from "react";

/** True while the Skill Tree workspace has a Skill selected (its inspector is open). */
const SkillSelectedContext = createContext(false);

export const SkillSelectedProvider = SkillSelectedContext.Provider;

export function useSkillSelected() {
  return useContext(SkillSelectedContext);
}
