import { randomUUID } from "node:crypto";
import type { AppDb } from "../db/client";
import { aiUsage } from "../db/schema";
import { estimateCostUsd, type AiConfig, type CallKind } from "./config";

/** The tokens a provider reported for one call; undefined when it reported none. */
export interface ReportedUsage {
  inputTokens: number | undefined;
  outputTokens: number | undefined;
}

export type UsageRecorder = (kind: CallKind, usage: ReportedUsage) => Promise<void>;

/** The only thing logged when a row cannot be written. */
export const USAGE_NOT_RECORDED = "Could not record the token usage of an AI call.";

/**
 * Builds the function that stores one `ai_usage` row for a call that returned a
 * response. It never throws: a failed write only logs the fixed warning, so the
 * database error (which can quote the statement) goes nowhere.
 */
export function usageRecorder(options: {
  db: AppDb;
  config: AiConfig;
  now: () => Date;
  warn: (message: string) => void;
}): UsageRecorder {
  const { db, config, now, warn } = options;
  return async (kind, { inputTokens, outputTokens }) => {
    try {
      const model = config.model ?? "";
      const cost =
        inputTokens === undefined || outputTokens === undefined
          ? undefined
          : estimateCostUsd(config.settings, model, { inputTokens, outputTokens });
      // Global accounting: no Learner content, no Learner attribution here.
      await db.insert(aiUsage).values({
        id: randomUUID(),
        createdAt: now(),
        provider: config.provider,
        model,
        callKind: kind,
        inputTokens: inputTokens ?? null,
        outputTokens: outputTokens ?? null,
        estimatedCostUsd: cost ?? null,
      });
    } catch {
      warn(USAGE_NOT_RECORDED);
    }
  };
}
