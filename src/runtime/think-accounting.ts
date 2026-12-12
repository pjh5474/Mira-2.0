// Pure rules for metering Think/Workers AI inference at the model boundary (no Cloudflare imports; unit-tested under plain Node).
import { hasThinkPrice, thinkCostUsd, thinkRoute } from "./pricing";
import { SseFrames } from "./sse-frames";
import { ORIGINAL_READS_PER_TURN } from "./document-reader";

/** The generation profile of the routing experiment (also asserted against the effective outbound request in tests). */
export const THINK_PROFILE = { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0 } as const;
export const thinkRequestUsd = (raw: string | undefined) => {
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : 0.03;
};
/** The ONLY tools the routing model can see. Workspace, mutation, resource and script tools are not offered (and Think's capability text is trimmed to match). */
export const ACTIVE_TOOLS = ["listCaseFiles", "startUtility", "activate_skill"] as const;
export const TIMELINE_TOOLS = ["ls", "find", "grep", "read", "activate_skill", "read_skill_resource", "buildTimelineWorkbook"] as const;
export const TIMELINE_PROFILE = { maxSteps: 10, maxOutputTokens: 3072, reasoningEffort: "low", maxRetries: 0, durationMs: 120_000, maxInputTokensPerCall: 32_000 } as const;
export const WORKSPACE_TOOLS = ["ls", "find", "grep", "read", "activate_skill", "read_skill_resource", "buildWorkbook"] as const;
const SKILL_DRAFT_TOOLS = ["activate_skill", "read_skill_resource", "proposeSkill"] as const;
/** ADR-82 / ADR-83: Think's native context tools, offered only in Product conversations (eligible conversation search and working memory). */
export const PRODUCT_CONTEXT_TOOLS = ["search_context", "set_context"] as const;
/** Slice 4 (ADR-84): the joined procedural specialist. The parent offers `consultProcedure`; the child's requests may name only `readProcedure`. */
export const SPECIALIST_CHILD_TOOLS = ["readProcedure"] as const;
/**
 * Local ceilings of one consultation inside the parent's own limits: child inference calls and original reads it may use, and the parent
 * calls kept free for Main Think's synthesis after it returns. At most one consultation per booked request.
 */
export const SPECIALIST_LIMITS = { childCalls: 3, reads: 2, synthesisCalls: 2, questionChars: 2000, findingChars: 6000, documents: 4 } as const;
/**
 * F6: the specialist is an evaluation-only capability. It is effective only when switched on AND the deployment's trusted identity is the
 * company TEST environment: MIRA_ENV and MIRA_ENV_INDICATOR come from that environment's own wrangler.jsonc block, never from a request.
 * Anywhere else (Production, company-dev, personal) the switch alone admits nothing.
 */
export const SPECIALIST_ENVIRONMENT = "company-test";
export const specialistConfigured = (env: Env) => (env as Env & { MIRA_THINK_SPECIALIST_ENABLED?: string }).MIRA_THINK_SPECIALIST_ENABLED === "true";
export const specialistEnabled = (env: Env) => specialistConfigured(env)
  && (env as Env & { MIRA_ENV?: string }).MIRA_ENV === SPECIALIST_ENVIRONMENT && (env as Env & { MIRA_ENV_INDICATOR?: string }).MIRA_ENV_INDICATOR === "TEST";
/**
 * `product` (ADR-70): a product conversation turn also searches and opens the organization's knowledge (findDocuments, openDocument).
 * `specialist` (ADR-84): a Product turn with originals may also consult the procedural specialist.
 */
export const workspaceTools = (originals: boolean, skillDraft = false, production = false, product = false, specialist = false, largeDocuments = false, records = false) => skillDraft ? [...SKILL_DRAFT_TOOLS]
  : [...WORKSPACE_TOOLS, ...(product ? ["findDocuments", "openDocument", ...PRODUCT_CONTEXT_TOOLS] : []), ...(originals ? ["readDocument", ...(largeDocuments ? ["extractDocument"] : [])] : []), ...(production ? ["proposeDocument", "getDocumentProduction"] : []),
    ...(product && originals && specialist ? ["consultProcedure"] : []), ...(product && records ? ["citeText", "proposeContactLog", "findRecords", "proposeIssue", "proposeAction", "proposeDecision", "proposeMilestone", "describeRecording", "findNotes", "findProjectQa"] : [])];
export const originalsEnabled = (env: Env) => (env as Env & { MIRA_THINK_ORIGINALS_ENABLED?: string }).MIRA_THINK_ORIGINALS_ENABLED === "true";
export const WORKSPACE_PROFILE = { ...TIMELINE_PROFILE, maxSteps: 16, maxOriginalReads: ORIGINAL_READS_PER_TURN,
  maxRequests: 2, maxBookings: 6, requestUsd: 0.10, caseUsd: 0.30, experimentUsd: 0.30 } as const;
/**
 * Product conversations (owner, 2026-12-05): up to ten Think requests per conversation (case ledger) and per evaluation run (experiment
 * ledger) instead of two. Only the count changes: the per-request reservation and the case and experiment ceilings of the workspace profile
 * still apply and bind first unless turns cost little (Luna: $0.10 reserved per request against $0.30 ceilings). The booking-attempt bound
 * keeps the standard profile's four spare attempts. Studio and earlier evaluation profiles keep WORKSPACE_PROFILE.
 */
export const PRODUCT_REQUEST_LIMITS = { maxRequests: 10, maxBookings: 14 } as const;
/**
 * Opt-in bounded profile for multi-source company-procedure tasks. Admission still uses the selected model's reservation and measured prior usage.
 * Selected only by MIRA_THINK_WORKSPACE_PROFILE=extended; every other value is the standard profile.
 */
export const WORKSPACE_EXTENDED_PROFILE = { ...WORKSPACE_PROFILE, maxSteps: 24, maxOriginalReads: 16, maxOutputTokens: 4096,
  maxInputTokensPerCall: 80_000, durationMs: 240_000 } as const;
export type WorkspaceProfile = { readonly [K in keyof typeof WORKSPACE_PROFILE]: (typeof WORKSPACE_PROFILE)[K] extends number ? number : (typeof WORKSPACE_PROFILE)[K] };
export const workspaceProfileName = (env: Env) =>
  (env as Env & { MIRA_THINK_WORKSPACE_PROFILE?: string }).MIRA_THINK_WORKSPACE_PROFILE === "extended" ? "extended" as const : "standard" as const;
/**
 * Primary agent models for workspace turns (an explicit allow-list, Luna the default). Each is a priced OpenAI Responses model with its own
 * reservations: per request, per case (Think role) and per experiment.
 */
export const LUNA_MODEL = "openai/gpt-6-luna";
export const SOL_MODEL = "openai/gpt-6.2-sol";
export const PRIMARY_MODELS: Readonly<Record<string, { requestUsd: number; caseUsd: number; experimentUsd: number }>> = Object.freeze({
  [LUNA_MODEL]: { requestUsd: 0.10, caseUsd: 0.30, experimentUsd: 0.30 },
  [SOL_MODEL]: { requestUsd: 2.00, caseUsd: 4.00, experimentUsd: 4.00 }
});
/**
 * The experiment caps an evaluation deployment may use, per primary model. The first is the model's experiment reservation. Sol also allows
 * $5.00 on company-test only (owner-approved 2026-12-10 for kr-sol-1, R2: 25 turns at a $2.00 reservation each). Pilot envelopes keep their own bounds.
 */
export const EXPERIMENT_CAPS_USD: Readonly<Record<string, readonly number[]>> = Object.freeze({ [LUNA_MODEL]: [0.30], [SOL_MODEL]: [4.00, 5.00] });
export const isPrimaryModel = (model: string | undefined): model is string => !!model && Object.hasOwn(PRIMARY_MODELS, model) &&
  hasThinkPrice(model) && thinkRoute(model) === "openai-responses";
/** The trusted company TEST identity (MIRA_ENV and MIRA_ENV_INDICATOR come from that environment's own wrangler.jsonc block). */
export const companyTest = (env: Env) => (env as Env & { MIRA_ENV?: string }).MIRA_ENV === SPECIALIST_ENVIRONMENT
  && (env as Env & { MIRA_ENV_INDICATOR?: string }).MIRA_ENV_INDICATOR === "TEST";
/**
 * Released product capabilities (owner, 2026-12-12): validated on company-test and available in Production (company-dev) too. Named
 * environments only: mira-dev, personal and local targets stay off. Production keeps its own limits and accounting; this changes availability only.
 */
export const releasedCapability = (env: Env) => companyTest(env) || (env as Env & { MIRA_ENV?: string }).MIRA_ENV === "company-dev";
/**
 * Large-document reading (owner, 2026-12-11; Production 2026-12-12): a turn can investigate 40-100 page documents: full-text extraction
 * (extractDocument), larger text openings, and a longer turn with more steps and original reads. The per-call input bound, the dollar
 * guard, the Reader's per-selection lifecycle and every authorization stay.
 */
export const largeDocumentsEnabled = releasedCapability;
/** Slice 3 record tools in Think (Contact Log, issues, actions, decisions, milestones; text citations) and automatic organization (Workers AI). */
export const recordsEnabled = releasedCapability;
/** Audio transcription (ADR-86): company TEST only. Real recordings need a recording, processing and retention authorization, and xAI STT is a separate processor. */
export const audioEnabled = companyTest;
/** A failed turn's internal reason in its notice (owner, 2026-12-11): a company TEST diagnostic, never shown in Production. */
export const turnDiagnostics = companyTest;
export const LARGE_DOCUMENT_PROFILE = { maxSteps: 40, maxOriginalReads: 40, durationMs: 300_000, maxOutputTokens: 8192 } as const;
export const workspaceProfile = (env: Env): WorkspaceProfile => {
  const base = workspaceProfileName(env) === "extended" ? WORKSPACE_EXTENDED_PROFILE : WORKSPACE_PROFILE;
  const large = largeDocumentsEnabled(env) ? LARGE_DOCUMENT_PROFILE : {};
  const model = env.MIRA_THINK_MODEL;
  if (!isPrimaryModel(model)) return { ...base, ...large };
  // Sol's standard workspace can carry larger requests within its existing call-by-call dollar guard (ADR-75).
  const maxInputTokensPerCall = base === WORKSPACE_PROFILE && model === SOL_MODEL ? 128_000 : base.maxInputTokensPerCall;
  return { ...base, ...PRIMARY_MODELS[model], maxInputTokensPerCall, ...large };
};
export const workspaceFlag = (env: Env) => (env as Env & { MIRA_THINK_WORKSPACE_ENABLED?: string }).MIRA_THINK_WORKSPACE_ENABLED === "true";
/**
 * Continuous pilot (2026-12-08, deployment checklist §D): an envelope id `pilot-YYYY-MM` is an environment-level Think budget envelope for
 * one calendar month of the single-organization pilot, not per-organization billing. It reuses the experiment envelope ledger
 * (`experiment-<id>`) and differs from an experiment in two ways only: its cap is the owner's explicit monthly amount (at least the model's
 * experiment reservation, at most PILOT_CAP_MAX_USD) instead of exactly that reservation, and the per-conversation request counts are not
 * applied to it (they still apply to every conversation's own ledger). Rotation is a deliberate redeploy with the next month's id.
 */
export const PILOT_ENVELOPE = /^pilot-\d{4}-(0[1-9]|1[0-2])$/;
export const PILOT_CAP_MAX_USD = 200;
export const pilotEnvelope = (env: { MIRA_THINK_EXPERIMENT_ID?: string }) => PILOT_ENVELOPE.test(env.MIRA_THINK_EXPERIMENT_ID ?? "");
/** The envelope cap a workspace deployment needs: an experiment's equals the model's experiment reservation, or on company-test (TEST) one of its allowed evaluation caps (EXPERIMENT_CAPS_USD); a pilot's is within its bounds. */
export const envelopeCapReady = (env: Env) => {
  const cap = Number(env.MIRA_THINK_EXPERIMENT_CAP_USD), minimum = workspaceProfile(env).experimentUsd;
  return pilotEnvelope(env) ? Number.isFinite(cap) && cap >= minimum && cap <= PILOT_CAP_MAX_USD
    : cap === minimum || (env.MIRA_ENV === "company-test" && env.MIRA_ENV_INDICATOR === "TEST" && (EXPERIMENT_CAPS_USD[env.MIRA_THINK_MODEL ?? ""] ?? []).includes(cap));
};
export const workspaceProfileReady = (env: Env) => workspaceFlag(env)
  && (env as Env & { MIRA_THINK_TIMELINE_ENABLED?: string }).MIRA_THINK_TIMELINE_ENABLED !== "true"
  && isPrimaryModel(env.MIRA_THINK_MODEL)
  && Number(env.MIRA_THINK_REQUEST_USD) === workspaceProfile(env).requestUsd
  && Number(env.MIRA_BUDGET_THINK_USD) === workspaceProfile(env).caseUsd
  && envelopeCapReady(env);
/** Routing ceiling for the estimated input of one invocation. */
export const MAX_INPUT_TOKENS_PER_CALL = 16_000;

/** Admission heuristic: one token per two UTF-16 code units of the serialized request, including its JSON structure. */
export const estimateInputTokens = (inputs: unknown): number => Math.ceil(JSON.stringify(inputs ?? {}).length / 2);

export type CallState = "dispatched" | "usage" | "nousage" | "error";
/** One dispatched invocation. `cachedTok` / `writeTok` exist only for providers that report them (Responses route); `writeTok: null` = not reported. */
export interface CallRow { n: number; state: CallState; inTok: number; outTok: number; cachedTok?: number; writeTok?: number | null }
const callUsd = (model: string, c: CallRow) => thinkCostUsd(model, { inputTokens: c.inTok, outputTokens: c.outTok, cachedInputTokens: c.cachedTok ?? 0, ...(c.writeTok === null || c.writeTok === undefined ? {} : { cacheWriteTokens: c.writeTok }) });

export type Admission = { ok: true; estInput: number } | { ok: false; reason: string; limit?: "invocations" | "input" | "reservation" };

/**
 * May ONE more model invocation be dispatched for this request? Called before every invocation (including the 2nd..5th step of a request and any
 * continuation), so a reservation bounds invocations, not just admission. All numbers are estimates at list price.
 */
export function admitInvocation(a: { model: string; rowModel: string; requestUsd: number; calls: CallRow[]; maxCalls: number; inputs: unknown; maxOutputTokens?: number; maxInputTokensPerCall?: number }): Admission {
  if (a.model !== a.rowModel) return { ok: false, reason: "the model of this request is fixed" };
  if (a.calls.length >= a.maxCalls) return { ok: false, reason: `at most ${a.maxCalls} model invocations per request`, limit: "invocations" };
  if (a.calls.some((c) => c.state !== "usage")) return { ok: false, reason: "usage of an earlier invocation is not established; no further invocation" };
  const estInput = estimateInputTokens(a.inputs);
  const inputLimit = a.maxInputTokensPerCall ?? MAX_INPUT_TOKENS_PER_CALL;
  if (estInput > inputLimit) return { ok: false, reason: `input too large (about ${estInput} tokens; limit ${inputLimit})`, limit: "input" };
  // Earlier invocations at their measured usage, plus this one at its worst case (the whole estimated input uncached, the full output cap).
  const prior = a.calls.map((c) => callUsd(a.model, c));
  const next = thinkCostUsd(a.model, { inputTokens: estInput, outputTokens: a.maxOutputTokens ?? THINK_PROFILE.maxOutputTokens });
  if (next === null || prior.some((x) => x === null)) return { ok: false, reason: "model is not priced" };
  const projected = (prior as number[]).reduce((n, x) => n + x, 0) + next;
  if (projected > a.requestUsd) return { ok: false, reason: `would exceed the request reservation ($${projected.toFixed(4)} > $${a.requestUsd})`, limit: "reservation" };
  return { ok: true, estInput };
}

export type Final =
  | { kind: "release"; costUsd: 0; why: "no invocation was dispatched" }
  | { kind: "settle"; costUsd: number; known: true; inTok: number; outTok: number }
  | { kind: "settle"; costUsd: null; known: false; inTok: number; outTok: number; why: string };

/**
 * What a finished request cost. No dispatched invocation = a PROVEN zero (the reservation is released). Every dispatched invocation with
 * established usage = a measured cost. Anything else (provider error after dispatch, stream without usage, cancelled stream) = UNKNOWN: the
 * reservation stays counted and flagged until an operator reconciles it. Never silently $0.
 */
export function finalCost(model: string, calls: CallRow[]): Final {
  if (!calls.length) return { kind: "release", costUsd: 0, why: "no invocation was dispatched" };
  const inTok = calls.reduce((n, c) => n + c.inTok, 0), outTok = calls.reduce((n, c) => n + c.outTok, 0);
  const bad = calls.filter((c) => c.state !== "usage");
  if (bad.length) return { kind: "settle", costUsd: null, known: false, inTok, outTok, why: `${bad.length} invocation(s) without established usage (${[...new Set(bad.map((c) => c.state))].join(", ")})` };
  const costs = calls.map((c) => callUsd(model, c));
  if (costs.some((x) => x === null)) return { kind: "settle", costUsd: null, known: false, inTok, outTok, why: "model is not priced, or reported usage is outside what can be priced" };
  return { kind: "settle", costUsd: (costs as number[]).reduce((n, x) => n + x, 0), known: true, inTok, outTok };
}

/** Parses Workers AI server-sent events incrementally: remembers the LAST usage object and the last finish reason. Never keeps reasoning or content text. */
export class SseUsage {
  #usage: ReturnType<typeof resultUsage> = null;
  finish: string | null = null;
  #frames = new SseFrames();
  get usage() { return this.finish ? this.#usage : null; }
  push(bytes: Uint8Array) {
    this.#frames.push(bytes, (data) => this.#event(data));
  }
  end() { this.#frames = new SseFrames(); }
  #event(d: string) {
    if (!d || d === "[DONE]") return;
    try {
      const c = JSON.parse(d);
      if (c?.usage !== undefined) this.#usage = resultUsage(c);
      const f = resultFinish(c);
      if (f) this.finish = f;
    } catch { /* not JSON: ignore */ }
  }
}

/** Usage of a non-streamed result, or null when absent (unmeasured). */
export function resultUsage(out: unknown): { inTok: number; outTok: number } | null {
  const u = (out as { usage?: { prompt_tokens?: number; completion_tokens?: number } } | null)?.usage;
  const i = u?.prompt_tokens, o = u?.completion_tokens;
  return typeof i === "number" && Number.isSafeInteger(i) && i >= 0 && typeof o === "number" && Number.isSafeInteger(o) && o >= 0 ? { inTok: i, outTok: o } : null;
}

export function resultFinish(out: unknown): string | null {
  const c = out as { finish_reason?: unknown; choices?: { finish_reason?: unknown }[] } | null;
  const f = c?.choices?.[0]?.finish_reason ?? c?.finish_reason;
  return typeof f === "string" && f.length > 0 ? f : null;
}
