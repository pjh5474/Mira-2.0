// Lightweight models for organizational metadata (owner decisions 2026-12-11; research: docs/research/mira-lightweight-decision-models-
// research.md): Cloudflare Clef-flash decisions (typed choice / noul / score questions over a state, several questions per call) and a small
// generative model for titles, summaries and tags. Both run through the Workers AI binding with the AI Gateway (no cache, no payload log)
// and are booked on the pilot envelope as utility runs, separately from Think's Luna/Sol bookings: a small reservation bounded by the
// (truncated) input, settled in full from the reported tokens (pilot.4 review F4). A call refused before inference is released; a failed
// call or incomplete usage after dispatch has unknown cost and is left unreconciled, as for Think and transcription. Results are suggestions for ordinary, reversible metadata only: never access,
// blinding, safety, deviation, eligibility, applicability or approval.

import { unknownSpendAdmits } from "../studio/limits";
import { parseBudget } from "./budget-config";
import { pilotEnvelope, recordsEnabled } from "./think-accounting";

export const DECISION_MODEL = "@cf/cloudflare/clef-flash";
export const TEXT_MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
/** USD per million tokens (Cloudflare model pages, 2026-12-11). Only these models may run here. */
export const UTILITY_PRICES: Readonly<Record<string, { input: number; output: number }>> = Object.freeze({
  [DECISION_MODEL]: { input: 0.038, output: 0 },
  [TEXT_MODEL]: { input: 0.351, output: 0.555 }
});
export const UTILITY_STATE_CHARS = 6000;
const MAX_OUTPUT_TOKENS = 300;

type E = Env & { MIRA_THINK_EXPERIMENT_ID?: string; MIRA_THINK_EXPERIMENT_CAP_USD?: string; MIRA_PAID_EXECUTION?: string; AI_GATEWAY_ID?: string };
export const utilityProblem = (env: E) => !recordsEnabled(env) ? "not enabled in this environment"
  : env.MIRA_PAID_EXECUTION !== "true" || !pilotEnvelope(env) ? "needs paid execution and the pilot envelope" : !env.AI_GATEWAY_ID ? "the AI Gateway is not configured" : null;

/** Tokens reported by a Workers AI response: decision models use input_tokens/output_tokens; chat models prompt_tokens/completion_tokens.
 *  Null unless every count the model bills for is reported: a missing output count is unknown, never zero, for a model priced on output. */
export function utilityUsage(r: unknown, model?: string): { input: number; output: number } | null {
  const u = (r && typeof r === "object" ? (r as { usage?: Record<string, unknown> }).usage : undefined) ?? undefined;
  if (!u) return null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const input = n(u.input_tokens) ?? n(u.prompt_tokens) ?? n(u.total_input_tokens);
  const output = n(u.output_tokens) ?? n(u.completion_tokens) ?? n(u.total_output_tokens);
  if (input === null) return null;
  if (output === null) return model && UTILITY_PRICES[model]?.output === 0 ? { input, output: 0 } : null;
  return { input, output };
}
/** Workers AI refusals documented as returned before inference (no model run, nothing billed): capacity, account limit, invalid or
 *  deprecated model, request too large, plan required. Anything else after dispatch has unknown cost. */
const NOT_RUN = /^(?:AiGatewayError:\s*)?(?:InferenceUpstreamError:\s*)?(3040|3036|3042|3006|5028|5035):/;
export const utilityCost = (model: string, u: { input: number; output: number }) =>
  Math.round(((u.input * UTILITY_PRICES[model]!.input + u.output * UTILITY_PRICES[model]!.output) / 1e6) * 1e8) / 1e8;
/** The reservation: the input as characters (an upper bound on tokens for Korean and English) plus the instructions, and the output cap. */
export const utilityReserve = (model: string, inputChars: number) =>
  Math.max(0.0001, Math.ceil(utilityCost(model, { input: inputChars + 1500, output: MAX_OUTPUT_TOKENS }) * 1e5) / 1e5);

/** costUsd is null when the spend is unknown (incomplete usage): never the reservation presented as spend. */
async function booked(env: E, model: string, input: unknown, inputChars: number, label: string, claimedRunId?: string): Promise<{ ok: true; result: unknown; costUsd: number | null; ms: number } | { ok: false; error: string }> {
  const problem = utilityProblem(env);
  if (problem) return { ok: false, error: problem };
  const runId = claimedRunId ?? `util-${crypto.randomUUID()}`, reserve = utilityReserve(model, inputChars);
  const ledgerName = `experiment-${env.MIRA_THINK_EXPERIMENT_ID}`;
  const X = env.CaseLedger.getByName(ledgerName);
  await X.create(ledgerName, `Think experiment ${env.MIRA_THINK_EXPERIMENT_ID}`, { ifMissing: true });
  const r = await X.reserve({ runId, role: "utility", label, fixedLimitUsd: reserve }, { perRunUsd: reserve, perCaseUsd: parseBudget(env.MIRA_THINK_EXPERIMENT_CAP_USD, 0), minStartUsd: reserve, unknownSpendAdmits: unknownSpendAdmits(env as Env) });
  if (!r.ok) return { ok: false, error: `pilot budget: ${r.reason}` };
  const t = Date.now();
  let result: unknown;
  try {
    result = await (env.AI as unknown as { run(m: string, i: unknown, o: unknown): Promise<unknown> }).run(model, input,
      { gateway: { id: env.AI_GATEWAY_ID!, skipCache: true, collectLog: false, metadata: { agent_role: "utility", run_id: runId } } });
  } catch (e) {
    const message = String((e as Error).message).slice(0, 150);
    // Three cases are kept apart: refused before inference (released at $0), and any other failure after dispatch, whose cost is unknown:
    // the reservation stays counted and the run is recorded as unreconciled (on company-test it does not block later work).
    if (NOT_RUN.test(message)) await X.release(runId);
    else await X.settle(runId, { costUsd: null, started: true, outcome: "failed", note: `${message}; cost unknown until reconciled`, uncertain: true });
    return { ok: false, error: message };
  }
  // Measured usage is settled in full, even above the reservation; incomplete usage leaves the cost unknown (never the reservation as spend).
  const usage = utilityUsage(result, model);
  const costUsd = usage ? utilityCost(model, usage) : null;
  await X.settle(runId, { costUsd, started: true, outcome: "answered", ...(usage ? {} : { note: "incomplete reported usage; cost unknown until reconciled", uncertain: true }) });
  return { ok: true, result, costUsd, ms: Date.now() - t };
}

export type DecisionQuestion = { type: "choice"; instructions: string; criteria: Record<string, string> } | { type: "noul"; instructions: string } | { type: "score"; instructions: string; criteria: string[] };
export interface DecisionAnswer { choice?: string; confidence?: number; probabilities?: Record<string, number>; noul?: number; score?: number }
/** One Clef-flash call with several typed questions over one state (truncated). */
export async function decide(env: E, state: string, questions: Record<string, DecisionQuestion>, label: string, runId?: string) {
  const s = state.slice(0, UTILITY_STATE_CHARS);
  const r = await booked(env, DECISION_MODEL, { model: "clef-flash", state: s, questions }, s.length + JSON.stringify(questions).length, label, runId);
  if (!r.ok) return r;
  const answers = (r.result as { answers?: Record<string, DecisionAnswer> }).answers;
  return answers && typeof answers === "object" ? { ok: true as const, answers, costUsd: r.costUsd, ms: r.ms } : { ok: false as const, error: "no answers in the response" };
}

/** One short generation returning JSON (title, summary, tags), from a small model; a malformed answer is a failure, not a guess. */
export async function generateJson<T>(env: E, system: string, text: string, label: string, runId?: string): Promise<{ ok: true; value: T; costUsd: number | null; ms: number } | { ok: false; error: string }> {
  const t = text.slice(0, UTILITY_STATE_CHARS);
  const r = await booked(env, TEXT_MODEL, { messages: [{ role: "system", content: system }, { role: "user", content: t }], max_tokens: MAX_OUTPUT_TOKENS, temperature: 0.2,
    response_format: { type: "json_object" } }, system.length + t.length, label, runId);
  if (!r.ok) return r;
  const raw = (r.result as { response?: unknown }).response;
  try {
    const value = (typeof raw === "string" ? JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) : raw) as T;
    return value && typeof value === "object" ? { ok: true, value, costUsd: r.costUsd, ms: r.ms } : { ok: false, error: "no JSON object in the answer" };
  } catch { return { ok: false, error: "the answer was not JSON" }; }
}

/** The best choice of a choice answer, or null when the model is unsure or picked the neutral option. */
export const confidentChoice = (a: DecisionAnswer | undefined, min = 0.5, neutral = "other") =>
  a?.choice && a.choice !== neutral && (a.confidence ?? a.probabilities?.[a.choice] ?? 0) >= min ? a.choice : null;
