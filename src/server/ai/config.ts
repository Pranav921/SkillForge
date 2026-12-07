// Server-side AI configuration. Everything here comes from environment
// variables read on the server. Nothing a request carries (operation input,
// form field, query string, cookie) can choose or change the provider.
//
// Secret names never start with NEXT_PUBLIC_, so Next.js never inlines them
// into client code.

export const PROVIDER_NAMES = ["none", "gemini", "anthropic", "fixture"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

/** One output limit per kind of provider call. */
export const CALL_KINDS = ["outline", "skillContent", "bossQuest"] as const;
export type CallKind = (typeof CALL_KINDS)[number];

/** How much a Gemini model may think before it answers. */
export const THINKING_LEVELS = ["low", "medium", "high"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
/** Sends no thinking level, for models without thinking levels. */
const NO_THINKING_LEVEL = "default";

/** How much effort a Claude model puts into an answer. */
export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];
/** Sends no effort, so the provider's own default applies. */
const NO_EFFORT = "default";

export const ENV = {
  provider: "SKILLFORGE_AI_PROVIDER",
  /** Must also be set before the `fixture` provider is honoured. */
  fixtureFlag: "SKILLFORGE_AI_FIXTURE_ENABLED",
  geminiApiKey: "SKILLFORGE_GEMINI_API_KEY",
  geminiModel: "SKILLFORGE_GEMINI_MODEL",
  geminiThinkingLevel: "SKILLFORGE_GEMINI_THINKING_LEVEL",
  anthropicApiKey: "SKILLFORGE_ANTHROPIC_API_KEY",
  anthropicModel: "SKILLFORGE_ANTHROPIC_MODEL",
  anthropicEffort: "SKILLFORGE_ANTHROPIC_EFFORT",
  /** The global daily cap on provider calls. */
  dailyCap: "SKILLFORGE_AI_DAILY_CAP",
  dailyCapPerLearner: "SKILLFORGE_AI_DAILY_CAP_PER_LEARNER",
  /** Decimal USD: the global daily estimated-spend cap. */
  dailyBudgetUsd: "SKILLFORGE_AI_DAILY_BUDGET_USD",
  maxConcurrentPerLearner: "SKILLFORGE_AI_MAX_CONCURRENT_PER_LEARNER",
  maxConcurrent: "SKILLFORGE_AI_MAX_CONCURRENT",
  /** `1` pauses AI for everyone, `0` or unset does not; any other value pauses too. */
  disabled: "SKILLFORGE_AI_DISABLED",
  /** Only the exact value `next-skill` turns prefetching on. */
  prefetch: "SKILLFORGE_AI_PREFETCH",
  timeoutMs: "SKILLFORGE_AI_TIMEOUT_MS",
  /** JSON: { "<model id>": { "inputPerMTok": 0.1, "outputPerMTok": 0.4 } } (USD). */
  prices: "SKILLFORGE_AI_PRICES",
  /** Not an AI setting: extra Host names `src/proxy.ts` accepts, comma-separated. */
  allowedHosts: "SKILLFORGE_ALLOWED_HOSTS",
  maxOutputTokens: {
    outline: "SKILLFORGE_AI_MAX_OUTPUT_TOKENS_OUTLINE",
    skillContent: "SKILLFORGE_AI_MAX_OUTPUT_TOKENS_SKILL_CONTENT",
    bossQuest: "SKILLFORGE_AI_MAX_OUTPUT_TOKENS_BOSS_QUEST",
  },
} as const satisfies Record<string, string | Record<string, string>>;

export const DEFAULTS = {
  dailyCap: 150,
  dailyCapPerLearner: 25,
  dailyBudgetUsd: 3,
  maxConcurrentPerLearner: 1,
  maxConcurrent: 3,
  timeoutMs: 60_000,
  geminiModel: "gemini-3.8-flash",
  geminiThinkingLevel: "low",
  anthropicEffort: "medium",
  // Thinking tokens count toward these limits, so they leave room for them.
  maxOutputTokens: { outline: 8_000, skillContent: 12_000, bossQuest: 16_000 },
} as const;

/** The one value of `SKILLFORGE_AI_PREFETCH` that turns prefetching on. */
export const PREFETCH_NEXT_SKILL = "next-skill";

/** Environment variables that mark a hosted deployment. Test-only providers are refused there. */
const HOSTED_ENV_MARKERS = [
  "VERCEL",
  "VERCEL_ENV",
  "NETLIFY",
  "RENDER",
  "RAILWAY_ENVIRONMENT",
  "FLY_APP_NAME",
  "DYNO",
  "AWS_LAMBDA_FUNCTION_NAME",
  "AWS_EXECUTION_ENV",
  "K_SERVICE",
  "CF_PAGES",
  "WEBSITE_SITE_NAME",
  "KUBERNETES_SERVICE_HOST",
] as const;

export interface ModelPrice {
  /** USD per million input tokens. */
  inputPerMTok: number;
  /** USD per million output tokens. */
  outputPerMTok: number;
}

export interface AiSettings {
  /** Global provider calls per UTC day. */
  dailyCap: number;
  /** Provider calls per Learner per UTC day. */
  dailyCapPerLearner: number;
  /** Global estimated spend per UTC day, in USD. 0 refuses every call. */
  dailyBudgetUsd: number;
  maxConcurrentPerLearner: number;
  maxConcurrent: number;
  /** `SKILLFORGE_AI_DISABLED`: AI is paused everywhere. */
  disabled: boolean;
  timeoutMs: number;
  /** Opt-in: write the recommended next Skill's content in the background. */
  prefetchNextSkill: boolean;
  maxOutputTokens: Record<CallKind, number>;
  prices: Record<string, ModelPrice>;
}

export interface AiLogger {
  warn(message: string): void;
}

export const consoleLogger: AiLogger = {
  warn: (message) => console.warn(`[skillforge:ai] ${message}`),
};

export interface AiConfig {
  /** The configured provider. `none` also when the value was unknown. */
  readonly provider: ProviderName;
  /** True only when the provider can really be used. */
  readonly available: boolean;
  /** Why AI is unavailable. Never contains a secret. */
  readonly unavailableReason?: string;
  readonly model?: string;
  /** Gemini only. Unset means no thinking level is sent. */
  readonly thinkingLevel?: ThinkingLevel;
  /** Anthropic only. Unset means no effort is sent. */
  readonly effort?: EffortLevel;
  readonly settings: AiSettings;
  // Also defined, but not enumerable (so JSON and logging skip them):
  // `apiKey?: string` and `secrets: readonly string[]`.
}

/** The secret parts of a config, for the code that builds the provider only. */
export function configApiKey(config: AiConfig): string | undefined {
  return (config as { apiKey?: string }).apiKey;
}

export function configSecrets(config: AiConfig): readonly string[] {
  return (config as { secrets?: readonly string[] }).secrets ?? [];
}

export function redactSecrets(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s) out = out.split(s).join("[redacted]");
  return out;
}

export interface LoadOptions {
  logger?: AiLogger;
  /** Overrides detection of a production build (default: NODE_ENV === "production"). */
  productionBuild?: boolean;
}

function trimmed(value: string | undefined): string | undefined {
  const v = value?.trim();
  return v ? v : undefined;
}

/** Environment variables as a plain record (so tests need not supply NODE_ENV). */
export type AiEnv = Record<string, string | undefined>;

function readInt(
  env: AiEnv,
  name: string,
  fallback: number,
  min: number,
  warn: (m: string) => void,
): number {
  const raw = trimmed(env[name]);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) {
    warn(`${name} must be a whole number of at least ${min}; using ${fallback}.`);
    return fallback;
  }
  return n;
}

/** A decimal number of at least 0; invalid values are logged and replaced by the default. */
function readDecimal(
  env: AiEnv,
  name: string,
  fallback: number,
  warn: (m: string) => void,
): { value: number; set: boolean } {
  const raw = trimmed(env[name]);
  if (raw === undefined) return { value: fallback, set: false };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    warn(`${name} must be a number of at least 0; using ${fallback}.`);
    return { value: fallback, set: false };
  }
  return { value: n, set: true };
}

/** The emergency disable fails safe: only `0` or unset leaves AI on. */
function readDisabled(env: AiEnv, warn: (m: string) => void): boolean {
  const raw = trimmed(env[ENV.disabled]);
  if (raw === undefined || raw === "0") return false;
  if (raw !== "1") warn(`${ENV.disabled} must be 1 or 0; AI is paused.`);
  return true;
}

function readPrices(
  env: AiEnv,
  warn: (m: string) => void,
): Record<string, ModelPrice> {
  const raw = trimmed(env[ENV.prices]);
  if (raw === undefined) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    const out: Record<string, ModelPrice> = {};
    for (const [model, p] of Object.entries(parsed)) {
      const price = p as Partial<ModelPrice> | null;
      const input = price?.inputPerMTok;
      const output = price?.outputPerMTok;
      if (
        typeof input !== "number" ||
        typeof output !== "number" ||
        !(input >= 0) ||
        !(output >= 0)
      ) {
        throw new Error(`bad price for a model`);
      }
      out[model] = { inputPerMTok: input, outputPerMTok: output };
    }
    return out;
  } catch {
    warn(`${ENV.prices} is not valid; cost estimates are off.`);
    return {};
  }
}

/** Shared with the test-only auth provider, which is refused in the same places. */
export function hostedEnvironment(env: AiEnv): boolean {
  return HOSTED_ENV_MARKERS.some((name) => trimmed(env[name]) !== undefined);
}

function withHidden(
  config: AiConfig,
  apiKey: string | undefined,
  secrets: readonly string[],
): AiConfig {
  Object.defineProperty(config, "apiKey", { value: apiKey, enumerable: false });
  Object.defineProperty(config, "secrets", { value: secrets, enumerable: false });
  return config;
}

/**
 * Reads the AI configuration. It never throws: anything missing or invalid
 * gives `available: false`, with a message logged for the owner. There is no
 * fallback to another provider.
 */
export function loadAiConfig(
  env: AiEnv = process.env,
  options: LoadOptions = {},
): AiConfig {
  const secrets = [trimmed(env[ENV.geminiApiKey]), trimmed(env[ENV.anthropicApiKey])].filter(
    (s): s is string => s !== undefined,
  );
  const base = options.logger ?? consoleLogger;
  const warn = (m: string) => base.warn(redactSecrets(m, secrets));

  const budget = readDecimal(env, ENV.dailyBudgetUsd, DEFAULTS.dailyBudgetUsd, warn);
  const settings: AiSettings = {
    dailyCap: readInt(env, ENV.dailyCap, DEFAULTS.dailyCap, 0, warn),
    dailyCapPerLearner: readInt(
      env,
      ENV.dailyCapPerLearner,
      DEFAULTS.dailyCapPerLearner,
      0,
      warn,
    ),
    dailyBudgetUsd: budget.value,
    maxConcurrentPerLearner: readInt(
      env,
      ENV.maxConcurrentPerLearner,
      DEFAULTS.maxConcurrentPerLearner,
      0,
      warn,
    ),
    maxConcurrent: readInt(env, ENV.maxConcurrent, DEFAULTS.maxConcurrent, 0, warn),
    disabled: readDisabled(env, warn),
    timeoutMs: readInt(env, ENV.timeoutMs, DEFAULTS.timeoutMs, 1, warn),
    // Exactly `next-skill`; unset, empty or any other value is off.
    prefetchNextSkill: env[ENV.prefetch] === PREFETCH_NEXT_SKILL,
    maxOutputTokens: {
      outline: readInt(env, ENV.maxOutputTokens.outline, DEFAULTS.maxOutputTokens.outline, 1, warn),
      skillContent: readInt(
        env,
        ENV.maxOutputTokens.skillContent,
        DEFAULTS.maxOutputTokens.skillContent,
        1,
        warn,
      ),
      bossQuest: readInt(
        env,
        ENV.maxOutputTokens.bossQuest,
        DEFAULTS.maxOutputTokens.bossQuest,
        1,
        warn,
      ),
    },
    prices: readPrices(env, warn),
  };

  const unavailable = (
    provider: ProviderName,
    reason: string,
    log: boolean,
  ): AiConfig => {
    if (log) warn(`AI is unavailable: ${reason}`);
    return withHidden(
      { provider, available: false, unavailableReason: reason, settings },
      undefined,
      secrets,
    );
  };

  // A spend cap in force (the default one too) needs a price for the model, or
  // the spend could not be counted: AI is then unavailable (fails closed). A
  // budget of 0 refuses every call anyway, so it needs no price. `fixture` makes
  // no paid calls, so only a budget that was set applies to it.
  const failClosedOnPrice = (provider: ProviderName, model: string): AiConfig | null => {
    if (provider === "fixture" && !budget.set) return null;
    if (budget.value <= 0 || settings.prices[model]) return null;
    return unavailable(
      provider,
      `${ENV.dailyBudgetUsd} is above 0 (default ${DEFAULTS.dailyBudgetUsd}) but ${ENV.prices} has no price for the configured model.`,
      true,
    );
  };

  const raw = trimmed(env[ENV.provider]);
  if (settings.disabled) {
    const known = (PROVIDER_NAMES as readonly string[]).includes(raw ?? "none");
    return unavailable(known ? ((raw ?? "none") as ProviderName) : "none", PAUSED_REASON, false);
  }
  if (raw === undefined || raw === "none") {
    return unavailable("none", "No AI provider is configured.", false);
  }
  if (!(PROVIDER_NAMES as readonly string[]).includes(raw)) {
    return unavailable(
      "none",
      `${ENV.provider} has an unknown value; expected one of ${PROVIDER_NAMES.join(", ")}.`,
      true,
    );
  }
  const provider = raw as ProviderName;

  if (provider === "fixture") {
    if (options.productionBuild ?? env.NODE_ENV === "production") {
      return unavailable("fixture", "The fixture provider is refused in a production build.", true);
    }
    if (hostedEnvironment(env)) {
      return unavailable(
        "fixture",
        "The fixture provider is refused in a hosted deployment environment.",
        true,
      );
    }
    if (trimmed(env[ENV.fixtureFlag]) !== "1") {
      return unavailable(
        "fixture",
        `The fixture provider needs ${ENV.fixtureFlag}=1 (a test-only flag).`,
        true,
      );
    }
    const closed = failClosedOnPrice(provider, "fixture");
    if (closed) return closed;
    return withHidden(
      { provider, available: true, model: "fixture", settings },
      undefined,
      secrets,
    );
  }

  if (provider === "gemini") {
    const apiKey = trimmed(env[ENV.geminiApiKey]);
    if (!apiKey) {
      return unavailable("gemini", `${ENV.geminiApiKey} is not set.`, true);
    }
    const model = trimmed(env[ENV.geminiModel]) ?? DEFAULTS.geminiModel;
    const level = trimmed(env[ENV.geminiThinkingLevel]) ?? DEFAULTS.geminiThinkingLevel;
    const thinkingLevel = THINKING_LEVELS.find((l) => l === level);
    if (!thinkingLevel && level !== NO_THINKING_LEVEL) {
      return unavailable(
        "gemini",
        `${ENV.geminiThinkingLevel} has an unknown value; expected one of ${[...THINKING_LEVELS, NO_THINKING_LEVEL].join(", ")}.`,
        true,
      );
    }
    const closed = failClosedOnPrice(provider, model);
    if (closed) return closed;
    return withHidden(
      { provider, available: true, model, ...(thinkingLevel ? { thinkingLevel } : {}), settings },
      apiKey,
      secrets,
    );
  }

  // anthropic: an explicit key and an explicitly named model; no default model.
  const apiKey = trimmed(env[ENV.anthropicApiKey]);
  const model = trimmed(env[ENV.anthropicModel]);
  if (!apiKey) return unavailable("anthropic", `${ENV.anthropicApiKey} is not set.`, true);
  if (!model) return unavailable("anthropic", `${ENV.anthropicModel} is not set.`, true);
  const rawEffort = trimmed(env[ENV.anthropicEffort]) ?? DEFAULTS.anthropicEffort;
  const effort = EFFORT_LEVELS.find((l) => l === rawEffort);
  if (!effort && rawEffort !== NO_EFFORT) {
    return unavailable(
      "anthropic",
      `${ENV.anthropicEffort} has an unknown value; expected one of ${[...EFFORT_LEVELS, NO_EFFORT].join(", ")}.`,
      true,
    );
  }
  const closed = failClosedOnPrice(provider, model);
  if (closed) return closed;
  return withHidden(
    { provider, available: true, model, ...(effort ? { effort } : {}), settings },
    apiKey,
    secrets,
  );
}

/** Why AI is unavailable when `SKILLFORGE_AI_DISABLED` pauses it. */
const PAUSED_REASON = "AI is paused (SKILLFORGE_AI_DISABLED).";

/** True when AI is unavailable because of the emergency disable. */
export function isPausedConfig(config: AiConfig): boolean {
  return config.settings.disabled;
}

/** The only view of AI status that may reach a client. No settings, no secrets. */
export interface PublicAiStatus {
  available: boolean;
  provider: ProviderName;
  message?: string;
}

export function publicAiStatus(config: AiConfig): PublicAiStatus {
  return {
    available: config.available,
    provider: config.provider,
    ...(config.available ? {} : { message: "AI is unavailable." }),
  };
}

/** Estimated cost in USD, or undefined when no price is configured for the model. */
export function estimateCostUsd(
  settings: AiSettings,
  modelId: string,
  usage: { inputTokens: number; outputTokens: number },
): number | undefined {
  const price = settings.prices[modelId];
  if (!price) return undefined;
  return (
    (usage.inputTokens * price.inputPerMTok + usage.outputTokens * price.outputPerMTok) /
    1_000_000
  );
}
