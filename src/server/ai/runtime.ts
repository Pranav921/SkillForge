import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { AppDb } from "../db/client";
import {
  configApiKey,
  configSecrets,
  consoleLogger,
  loadAiConfig,
  publicAiStatus,
  redactSecrets,
  type AiConfig,
  type AiEnv,
  type AiLogger,
  type PublicAiStatus,
} from "./config";
import { reserveAiCall, txRunner, type CallLimits, type RunInTx } from "./daily-cap";
import { acquireContentLease, acquireSlot, type Lease } from "./leases";
import {
  createFixtureModel,
  type AiLanguageModel,
  type FixtureModel,
} from "./fixture-model";
import { usageRecorder, type UsageRecorder } from "./usage";

/** Why a provider call was refused before it was sent. The messages are fixed. */
export type AiLimitCode = "daily_cap_reached" | "learner_cap_reached" | "ai_paused";

/**
 * Marks a limit error. A registered symbol, not `instanceof`, so it is still
 * recognised if a bundler loads this module twice.
 */
const LIMIT_BRAND = Symbol.for("skillforge.aiLimitError");
const LIMIT_CODES: readonly string[] = ["daily_cap_reached", "learner_cap_reached", "ai_paused"];

/** Thrown before any provider call when a limit stops it. Nothing is sent. */
export class AiLimitError extends Error {
  readonly [LIMIT_BRAND] = true;
  constructor(readonly code: AiLimitCode) {
    super(code === "daily_cap_reached" ? "daily cap reached" : code.replaceAll("_", " "));
    this.name = "AiLimitError";
  }
}

/** The site's daily call cap or estimated-spend budget is used up. */
export class DailyCapReachedError extends AiLimitError {
  constructor() {
    super("daily_cap_reached");
    this.name = "DailyCapReachedError";
  }
}

export function isAiLimit(e: unknown): e is AiLimitError {
  return (
    typeof e === "object" &&
    e !== null &&
    (e as Record<symbol, unknown>)[LIMIT_BRAND] === true &&
    LIMIT_CODES.includes((e as { code?: string }).code ?? "")
  );
}

export function isDailyCapReached(e: unknown): e is AiLimitError {
  return isAiLimit(e) && e.code === "daily_cap_reached";
}

/**
 * Builders for the real providers. Only the configured provider's builder is
 * ever called, and a failure is never answered by trying another provider.
 */
export interface ModelFactories {
  gemini(options: { apiKey: string; model: string }): AiLanguageModel;
  anthropic(options: {
    apiKey: string;
    model: string;
    /** Only tests set this, to run the real adapter offline. */
    fetch?: typeof globalThis.fetch;
  }): AiLanguageModel;
  fixture(): FixtureModel;
}

/**
 * Passed explicitly: otherwise the adapter reads `ANTHROPIC_BASE_URL`, which
 * could send the API key to another host.
 */
const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";

export const defaultFactories: ModelFactories = {
  gemini: ({ apiKey, model }) =>
    createGoogleGenerativeAI({ apiKey })(model) as AiLanguageModel,
  anthropic: ({ apiKey, model, fetch }) =>
    createAnthropic({ apiKey, baseURL: ANTHROPIC_BASE_URL, fetch })(model) as AiLanguageModel,
  fixture: createFixtureModel,
};

/** Removes secret values from an error (message, stack, string and JSON fields, cause). */
export function sanitizeError(e: unknown, secrets: readonly string[]): unknown {
  if (secrets.length === 0 || !(e instanceof Error)) {
    return typeof e === "string" ? redactSecrets(e, secrets) : e;
  }
  const error = e as Error & Record<string, unknown>;
  const seen = new Set<unknown>();
  // Writes only when the value changes. Some errors (DOMException) have a
  // getter-only `message`; fall back to shadowing it with an own property.
  // Returns false when the value could not be replaced.
  const setProp = (err: Record<string, unknown>, key: string, value: unknown) => {
    if (err[key] === value) return true;
    try {
      err[key] = value;
      if (err[key] === value) return true;
    } catch {
      // Try defineProperty below.
    }
    try {
      Object.defineProperty(err, key, {
        value,
        writable: true,
        configurable: true,
        enumerable: false,
      });
      return err[key] === value;
    } catch {
      return false;
    }
  };
  const clean = (err: Error & Record<string, unknown>): boolean => {
    if (seen.has(err)) return true;
    seen.add(err);
    let ok = setProp(err, "message", redactSecrets(err.message, secrets));
    if (err.stack) setProp(err, "stack", redactSecrets(err.stack, secrets));
    // `cause` is not enumerable, so list own names rather than own keys.
    for (const key of Object.getOwnPropertyNames(err)) {
      if (key === "message" || key === "stack") continue;
      const value = err[key];
      if (key === "cause" && value instanceof Error) {
        ok = clean(value as Error & Record<string, unknown>) && ok;
      } else if (typeof value === "string") {
        setProp(err, key, redactSecrets(value, secrets));
      } else if (typeof value === "object" && value !== null) {
        let replacement: unknown;
        try {
          replacement = JSON.parse(redactSecrets(JSON.stringify(value), secrets));
        } catch {
          replacement = undefined;
        }
        setProp(err, key, replacement);
      }
    }
    return ok;
  };
  if (clean(error)) return error;
  // The original could not be cleaned: hand on a fresh error that keeps its name.
  const fresh = new Error(redactSecrets(error.message, secrets));
  fresh.name = error.name;
  return fresh;
}

/**
 * Wraps a model so that every provider call takes one unit of the daily cap
 * first, atomically. A refused call throws `DailyCapReachedError` and the base
 * model is never reached. Retries and repair calls go through here too, so each
 * one counts. Errors leave with secrets removed.
 */
function guardModel(
  base: AiLanguageModel,
  options: {
    run: RunInTx;
    limits: CallLimits;
    now: () => Date;
    secrets: readonly string[];
  },
): AiLanguageModel {
  const reserve = async () => {
    const result = await reserveAiCall(options.run, options.limits, options.now());
    if (result.ok) return;
    switch (result.reason) {
      case "paused":
        throw new AiLimitError("ai_paused");
      case "learner_cap":
        throw new AiLimitError("learner_cap_reached");
      case "global_cap":
      case "budget":
        throw new DailyCapReachedError();
      default:
        // No such Learner: refuse without saying why.
        throw new Error("AI is unavailable");
    }
  };
  return {
    specificationVersion: "v4",
    provider: base.provider,
    modelId: base.modelId,
    get supportedUrls() {
      return base.supportedUrls;
    },
    doGenerate: async (callOptions) => {
      await reserve();
      try {
        return await base.doGenerate(callOptions);
      } catch (e) {
        throw sanitizeError(e, options.secrets);
      }
    },
    doStream: async (callOptions) => {
      await reserve();
      try {
        return await base.doStream(callOptions);
      } catch (e) {
        throw sanitizeError(e, options.secrets);
      }
    },
  };
}

export interface AiRuntime {
  readonly config: AiConfig;
  /** What may be shown to a client. */
  readonly status: PublicAiStatus;
  /** The capped model, or null when AI is unavailable. Use it with `generateText`. */
  readonly model: AiLanguageModel | null;
  /** Set only for the fixture provider, so tests can read its call count. */
  readonly fixture: FixtureModel | null;
  /** Records the tokens of a call that returned a response. It never throws. */
  readonly recordUsage: UsageRecorder;
  /** True when calls are reserved against one Learner's quota (see `forLearner`). */
  readonly bound: boolean;
  /**
   * The same runtime with every reservation, usage row, slot and lease bound to
   * this Learner. Use cases call it with the server-resolved Learner id.
   */
  forLearner(learnerId: string): AiRuntime;
  /** A concurrency slot for one generation, or null when busy. Release it in `finally`. */
  acquireSlot(): Promise<Lease | null>;
  /** The lease on one piece of content (`skill:<id>`), or null while another holds it. */
  acquireContentLease(key: string): Promise<Lease | null>;
}

export interface RuntimeOptions {
  db: AppDb;
  /** Defaults to `process.env`. Only the server environment; never request data. */
  env?: AiEnv;
  now?: () => Date;
  logger?: AiLogger;
  factories?: ModelFactories;
  productionBuild?: boolean;
}

/**
 * Builds the AI runtime from server configuration. Exactly the configured
 * provider is created; there is no fallback to another one.
 */
export function createAiRuntime(options: RuntimeOptions): AiRuntime {
  const base = options.logger ?? consoleLogger;
  const config = loadAiConfig(options.env ?? process.env, {
    logger: base,
    productionBuild: options.productionBuild,
  });
  const secrets = configSecrets(config);
  const warn = (m: string) => base.warn(redactSecrets(m, secrets));
  const now = options.now ?? (() => new Date());
  const { settings } = config;
  const limits: CallLimits = {
    globalCap: settings.dailyCap,
    learnerCap: settings.dailyCapPerLearner,
    budgetUsd: settings.dailyBudgetUsd,
  };

  // The provider is created once; each Learner-bound view wraps the same one.
  const factories = options.factories ?? defaultFactories;
  const apiKey = configApiKey(config);
  const modelId = config.model ?? "";
  let fixture: FixtureModel | null = null;
  let raw: AiLanguageModel | null = null;
  let status: PublicAiStatus = publicAiStatus(config);
  if (config.available) {
    try {
      switch (config.provider) {
        case "fixture":
          fixture = factories.fixture();
          raw = fixture;
          break;
        case "gemini":
          raw = factories.gemini({ apiKey: apiKey ?? "", model: modelId });
          break;
        case "anthropic":
          raw = factories.anthropic({ apiKey: apiKey ?? "", model: modelId });
          break;
        default:
          raw = null;
      }
    } catch (e) {
      const cleaned = sanitizeError(e, secrets);
      warn(
        `AI is unavailable: could not create the ${config.provider} provider (${
          cleaned instanceof Error ? cleaned.message : "unknown error"
        }).`,
      );
      raw = null;
      fixture = null;
      status = { available: false, provider: config.provider, message: "AI is unavailable." };
    }
  }

  const build = (learnerId?: string): AiRuntime => {
    const run = txRunner(options.db, learnerId);
    const bound = learnerId !== undefined;
    return {
      config,
      status,
      model: raw
        ? guardModel(raw, { run, limits, now, secrets })
        : null,
      fixture,
      recordUsage: usageRecorder({ run, config, now, warn }),
      bound,
      forLearner: (id) => build(id),
      acquireSlot: () =>
        acquireSlot(run, {
          perLearner: settings.maxConcurrentPerLearner,
          total: settings.maxConcurrent,
          timeoutMs: settings.timeoutMs,
        }),
      acquireContentLease: (key) => acquireContentLease(run, key, settings.timeoutMs),
    };
  };
  return build();
}
