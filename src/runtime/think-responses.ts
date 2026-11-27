// Pure rules for the OpenAI Responses API route of the Think model boundary (no Cloudflare imports; unit-tested under plain Node).
// The Worker-side boundary (ProjectAgent.getAIBinding().fetch) uses these to (1) refuse any outbound request that is not exactly the declared profile and
// (2) read usage from the provider's own terminal event. Nothing here keeps request or response text.
import { ACTIVE_TOOLS, THINK_PROFILE } from "./think-accounting";
import { thinkVendorModel } from "./pricing";

/** What Think's `createAI` provider-native path calls on the binding: `binding.fetch(<this origin>/ai-gateway/gateways/<id>/<provider>/<endpoint>)`. */
export const BINDING_ORIGIN = "https://workers-binding.ai";
export const responsesUrl = (gatewayId: string) => `${BINDING_ORIGIN}/ai-gateway/gateways/${encodeURIComponent(gatewayId)}/openai/v1/responses`;

export interface ResponsesUsage {
  inTok: number;
  outTok: number;
  cachedTok: number;
  /** null = the provider did not report cache-write tokens (the cost is then an upper bound, see pricing.thinkCostUsd). */
  writeTok: number | null;
  reasoningTok: number | null;
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const num = (o: unknown, k: string): unknown => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined);

/**
 * Validate and read a Responses `usage` object. Field meaning (OpenAI Responses API): `input_tokens` is the TOTAL input and INCLUDES `input_tokens_details.cached_tokens`;
 * `output_tokens` is the TOTAL output and INCLUDES `output_tokens_details.reasoning_tokens`; `total_tokens` = input + output. Anything that violates these relations
 * (negative or fractional counts, a subset larger than its total, a mismatching total) is NOT interpreted: null = usage not established = unknown spend.
 */
export function parseResponsesUsage(u: unknown): ResponsesUsage | null {
  if (!u || typeof u !== "object") return null;
  const input = num(u, "input_tokens"), output = num(u, "output_tokens");
  if (!isCount(input) || !isCount(output)) return null;
  const idet = num(u, "input_tokens_details"), odet = num(u, "output_tokens_details");
  const cached = num(idet, "cached_tokens") ?? 0;
  if (!isCount(cached) || cached > input) return null;
  const reasoning = num(odet, "reasoning_tokens");
  if (reasoning !== undefined && (!isCount(reasoning) || reasoning > output)) return null;
  const total = num(u, "total_tokens");
  if (total !== undefined && total !== input + output) return null;
  const w = num(idet, "cache_write_tokens") ?? num(idet, "cache_creation_tokens") ?? num(idet, "cache_creation_input_tokens");
  if (w !== undefined && (!isCount(w) || cached + w > input)) return null;
  return { inTok: input, outTok: output, cachedTok: cached, writeTok: w === undefined ? null : w, reasoningTok: reasoning === undefined ? null : reasoning };
}

/** Only the numeric leaves of a usage object (counts, never text), as JSON: kept so the real field names can be inspected after the first paid run. */
export function numericOnly(v: unknown, depth = 0): unknown {
  if (typeof v === "number") return v;
  if (!v || typeof v !== "object" || depth > 3) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) { const y = numericOnly(x, depth + 1); if (y !== undefined) out[k.slice(0, 40)] = y; }
  return out;
}

export type Terminal = "completed" | "incomplete" | "failed" | "error";
export interface Finished { terminal: Terminal | null; usage: ResponsesUsage | null; usageRaw: string | null; finish: string | null }

function fromResponse(type: Terminal, r: unknown): Finished {
  const usage = parseResponsesUsage(num(r, "usage"));
  const raw = num(r, "usage");
  const reason = num(num(r, "incomplete_details"), "reason");
  return { terminal: type, usage, usageRaw: raw ? JSON.stringify(numericOnly(raw)) : null, finish: type === "incomplete" ? `incomplete:${typeof reason === "string" ? reason.slice(0, 40) : "unknown"}` : type };
}

/** Result of a non-streamed Responses body. */
export function parseResponsesBody(text: string): Finished {
  try {
    const j = JSON.parse(text) as { status?: string; error?: unknown };
    const status = j.status === "incomplete" ? "incomplete" : j.status === "failed" ? "failed" : j.error ? "error" : "completed";
    return fromResponse(status, j);
  } catch { return { terminal: null, usage: null, usageRaw: null, finish: null }; }
}

/**
 * Incremental parser for the Responses server-sent events. The FIRST terminal event (`response.completed|incomplete|failed`, or `error`) is the only one that counts:
 * a repeated terminal event never adds usage twice. A stream that ends without a terminal event, or whose terminal event has no valid usage, yields no usage.
 */
export class ResponsesSse {
  result: Finished = { terminal: null, usage: null, usageRaw: null, finish: null };
  duplicateTerminals = 0;
  #buf = "";
  #dec = new TextDecoder();
  push(bytes: Uint8Array) {
    this.#buf += this.#dec.decode(bytes, { stream: true });
    let i: number;
    while ((i = this.#buf.indexOf("\n")) >= 0) { this.#line(this.#buf.slice(0, i)); this.#buf = this.#buf.slice(i + 1); }
  }
  end() { if (this.#buf) this.#line(this.#buf); this.#buf = ""; }
  #line(l: string) {
    l = l.replace(/\r$/, "");
    if (!l.startsWith("data:")) return;
    const d = l.slice(5).trim();
    if (!d || d === "[DONE]") return;
    let j: { type?: string; response?: unknown };
    try { j = JSON.parse(d); } catch { return; }
    const t = j.type === "response.completed" ? "completed" : j.type === "response.incomplete" ? "incomplete" : j.type === "response.failed" ? "failed" : j.type === "error" ? "error" : null;
    if (!t) return;
    if (this.result.terminal) { this.duplicateTerminals++; return; }
    this.result = t === "error" ? { terminal: "error", usage: null, usageRaw: null, finish: "error" } : fromResponse(t, j.response);
  }
}

export interface Shape { max_tokens: number | null; reasoning_effort: string | null; tools: string[]; messages: number; route: "openai-responses"; store: boolean | null; summary: boolean }
export type RequestCheck = { ok: true; shape: Shape; body: unknown } | { ok: false; reason: string };

/**
 * The outbound request must be EXACTLY the declared Luna profile; anything else is refused before it can reach the provider. Checked on what is actually
 * about to be sent (URL, method, headers and body as the SDK built them), not on configuration values.
 */
export function checkResponsesRequest(model: string, url: string, init: { method?: string; headers?: unknown; body?: unknown } | undefined, cfg: { gatewayId: string; byokAlias: string }): RequestCheck {
  const vendor = thinkVendorModel(model);
  if (!vendor) return { ok: false, reason: "this model has no Responses route" };
  if (!cfg.gatewayId || !cfg.byokAlias) return { ok: false, reason: "the gateway id and BYOK alias must be configured" };
  if (url !== responsesUrl(cfg.gatewayId)) return { ok: false, reason: "only the configured gateway's OpenAI Responses endpoint is allowed" };
  if ((init?.method ?? "GET").toUpperCase() !== "POST") return { ok: false, reason: "only POST" };
  if (typeof init?.body !== "string") return { ok: false, reason: "the request body must be a JSON string" };
  let b: Record<string, unknown>;
  try { b = JSON.parse(init.body); } catch { return { ok: false, reason: "the request body is not JSON" }; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, reason: "the request body is not an object" };
  const h = new Headers(init.headers as HeadersInit | undefined);
  for (const bad of ["authorization", "x-api-key", "cf-aig-authorization"]) if (h.has(bad)) return { ok: false, reason: `the Worker must not send ${bad} (the gateway holds the provider key)` };
  if (h.get("cf-aig-byok-alias") !== cfg.byokAlias) return { ok: false, reason: "cf-aig-byok-alias must be the configured OpenAI alias" };
  if (h.get("cf-aig-skip-cache") !== "true") return { ok: false, reason: "cf-aig-skip-cache must be true" };
  if (h.get("cf-aig-max-attempts") !== "1") return { ok: false, reason: "cf-aig-max-attempts must be 1" };
  if (h.get("cf-aig-collect-log-payload") !== "false") return { ok: false, reason: "gateway payload logging must be disabled (cf-aig-collect-log-payload: false)" };
  if (b.model !== vendor) return { ok: false, reason: `the request must name ${vendor}` };
  if (b.store !== false) return { ok: false, reason: "store must be false" };
  const reasoning = b.reasoning as { effort?: unknown; summary?: unknown } | undefined;
  if (reasoning?.effort !== THINK_PROFILE.reasoningEffort) return { ok: false, reason: `reasoning effort must be ${THINK_PROFILE.reasoningEffort}` };
  if (reasoning.summary !== undefined && reasoning.summary !== null) return { ok: false, reason: "no reasoning summary may be requested" };
  const max = b.max_output_tokens;
  if (!isCount(max) || max < 1 || max > THINK_PROFILE.maxOutputTokens) return { ok: false, reason: `max_output_tokens must be an integer from 1 to ${THINK_PROFILE.maxOutputTokens}` };
  for (const k of ["service_tier", "previous_response_id", "conversation", "prompt_cache_key", "background", "metadata", "user"]) if (b[k] !== undefined && b[k] !== null) return { ok: false, reason: `${k} is not allowed` };
  const inc = b.include;
  if (inc !== undefined && (!Array.isArray(inc) || inc.some((x) => x !== "reasoning.encrypted_content"))) return { ok: false, reason: "include may only name reasoning.encrypted_content" };
  const tools = Array.isArray(b.tools) ? (b.tools as { type?: unknown; name?: unknown }[]) : [];
  if (b.tools !== undefined && !Array.isArray(b.tools)) return { ok: false, reason: "tools must be a list" };
  for (const t of tools) {
    if (t?.type !== "function" || typeof t.name !== "string") return { ok: false, reason: "only function tools are allowed (no built-in provider tools)" };
    if (!(ACTIVE_TOOLS as readonly string[]).includes(t.name)) return { ok: false, reason: `tool ${t.name} is not on the allowlist` };
  }
  const input = Array.isArray(b.input) ? b.input.length : 0;
  return { ok: true, body: b, shape: { max_tokens: max, reasoning_effort: reasoning.effort as string, tools: tools.map((t) => String(t.name)), messages: input, route: "openai-responses", store: false, summary: false } };
}
