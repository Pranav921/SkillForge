import { sql } from "drizzle-orm";
import { estimateCostUsd, type AiConfig, type CallKind } from "./config";
import { utcDay, type RunInTx } from "./daily-cap";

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
 * response, with the bound Learner (when any), and adds its estimated cost to
 * the day's global total. One `SECURITY DEFINER` function does both. It never
 * throws: a failed write only logs the fixed warning, so the database error
 * (which can quote the statement) goes nowhere.
 */
export function usageRecorder(options: {
  run: RunInTx;
  config: AiConfig;
  now: () => Date;
  warn: (message: string) => void;
}): UsageRecorder {
  const { run, config, now, warn } = options;
  return async (kind, { inputTokens, outputTokens }) => {
    try {
      const model = config.model ?? "";
      const cost =
        inputTokens === undefined || outputTokens === undefined
          ? undefined
          : estimateCostUsd(config.settings, model, { inputTokens, outputTokens });
      const at = now();
      await run((tx) =>
        tx.execute(sql`
          SELECT skillforge.ai_record_usage(
            ${utcDay(at)}, ${at.toISOString()}::timestamptz, ${config.provider}, ${model},
            ${kind}, ${inputTokens ?? null}::integer, ${outputTokens ?? null}::integer,
            ${cost === undefined ? null : String(cost)}::numeric)`),
      );
    } catch {
      warn(USAGE_NOT_RECORDED);
    }
  };
}
