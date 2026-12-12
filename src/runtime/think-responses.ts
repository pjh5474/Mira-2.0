// Pure rules for the OpenAI Responses API route of the Think model boundary (no Cloudflare imports; unit-tested under plain Node).
// The Worker-side boundary (ProjectAgent.getAIBinding().fetch) uses these to (1) refuse any outbound request that is not exactly the declared profile and
// (2) read usage from the provider's own terminal event. Nothing here keeps request or response text.
import { ACTIVE_TOOLS, THINK_PROFILE, TIMELINE_PROFILE, TIMELINE_TOOLS, WORKSPACE_PROFILE, workspaceTools, type WorkspaceProfile } from "./think-accounting";
import { SseFrames } from "./sse-frames";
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

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const onlyKeys = (v: Record<string, unknown>, allowed: readonly string[]) => Object.keys(v).every((key) => allowed.includes(key));
const num = (o: unknown, k: string): unknown => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined);

/**
 * Validate and read a Responses `usage` object. Field meaning (OpenAI Responses API): `input_tokens` is the TOTAL input and INCLUDES `input_tokens_details.cached_tokens`;
 * `output_tokens` is the TOTAL output and INCLUDES `output_tokens_details.reasoning_tokens`; `total_tokens` = input + output. Anything that violates these relations
 * (negative or fractional counts, a subset larger than its total, a mismatching total) is NOT interpreted: null = usage not established = unknown spend.
 */
export function parseResponsesUsage(u: unknown): ResponsesUsage | null {
  if (!isRecord(u)) return null;
  const input = num(u, "input_tokens"), output = num(u, "output_tokens");
  if (!isCount(input) || !isCount(output)) return null;
  const idet = num(u, "input_tokens_details"), odet = num(u, "output_tokens_details");
  if (!isRecord(idet) || (odet !== undefined && !isRecord(odet))) return null;
  const cached = idet.cached_tokens;
  if (!isCount(cached) || cached > input) return null;
  const reasoning = num(odet, "reasoning_tokens");
  if (reasoning !== undefined && (!isCount(reasoning) || reasoning > output)) return null;
  const total = num(u, "total_tokens");
  if (!isCount(total) || total !== input + output) return null;
  const writes = ["cache_write_tokens", "cache_creation_tokens", "cache_creation_input_tokens"]
    .filter((key) => Object.hasOwn(idet, key)).map((key) => idet[key]);
  const w = writes[0];
  if (w !== undefined && (!isCount(w) || cached + w > input || writes.some((count) => count !== w))) return null;
  const ttl = idet.cache_write_tokens_details;
  if (ttl !== undefined && (!isRecord(ttl) || !onlyKeys(ttl, ["ttl_30m_tokens", "ttl_12h_tokens"])
    || !isCount(w) || (ttl.ttl_30m_tokens ?? 0) !== w
    || (Object.hasOwn(ttl, "ttl_30m_tokens") && !isCount(ttl.ttl_30m_tokens))
    || (Object.hasOwn(ttl, "ttl_12h_tokens") && ttl.ttl_12h_tokens !== 0))) return null;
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
export interface Finished { terminal: Terminal | null; usage: ResponsesUsage | null; usageRaw: string | null; finish: string | null; responseId?: string }
export const responseIdentifier = (v: unknown): string | undefined =>
  typeof v === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(v) ? v : undefined;

function fromResponse(type: Terminal, r: unknown): Finished {
  const status = num(r, "status");
  const usage = status === undefined || status === type ? parseResponsesUsage(num(r, "usage")) : null;
  const raw = num(r, "usage");
  const reason = num(num(r, "incomplete_details"), "reason");
  return { terminal: type, usage, usageRaw: raw ? JSON.stringify(numericOnly(raw)) : null,
    finish: type === "incomplete" ? `incomplete:${typeof reason === "string" ? reason.slice(0, 40) : "unknown"}` : type,
    responseId: responseIdentifier(num(r, "id")) };
}

/** Result of a non-streamed Responses body. */
export function parseResponsesBody(text: string): Finished {
  try {
    const j = JSON.parse(text) as { status?: string; error?: unknown };
    if (j.status === "completed" || j.status === "incomplete" || j.status === "failed") return fromResponse(j.status, j);
  } catch { /* invalid JSON */ }
  return { terminal: null, usage: null, usageRaw: null, finish: null };
}

/**
 * Incremental parser for the Responses server-sent events. The FIRST terminal event (`response.completed|incomplete|failed`, or `error`) is the only one that counts:
 * a repeated terminal event never adds usage twice. A stream that ends without a terminal event, or whose terminal event has no valid usage, yields no usage.
 */
export class ResponsesSse {
  result: Finished = { terminal: null, usage: null, usageRaw: null, finish: null };
  duplicateTerminals = 0;
  #frames = new SseFrames();
  push(bytes: Uint8Array) {
    this.#frames.push(bytes, (data, event) => this.#event(data, event));
  }
  end() { this.#frames = new SseFrames(); }
  #event(d: string, event: string) {
    if (!d || d === "[DONE]") return;
    let j: { type?: string; response?: unknown };
    try { j = JSON.parse(d); } catch { return; }
    const t = j?.type === "response.completed" ? "completed" : j?.type === "response.incomplete" ? "incomplete" : j?.type === "response.failed" ? "failed" : j?.type === "error" ? "error" : null;
    if (!t) return;
    if (this.result.terminal) { this.duplicateTerminals++; return; }
    if (event && event !== j.type) return;
    this.result = t === "error" ? { terminal: "error", usage: null, usageRaw: null, finish: "error" } : fromResponse(t, j.response);
  }
}

export interface Shape { max_tokens: number | null; reasoning_effort: string | null; tools: string[]; messages: number; route: "openai-responses"; store: boolean | null; summary: boolean }
export type RequestCheck = { ok: true; shape: Shape; body: unknown } | { ok: false; reason: string };

// The pinned Responses adapter sends text messages plus stateless function-call history.
// Keep provider-native input types (configuration updates, cache breakpoints, item references, media) out.
function textParts(content: unknown, type: string) {
  return Array.isArray(content) && content.length > 0 && content.every((part) =>
    isRecord(part) && onlyKeys(part, ["type", "text"]) && part.type === type && typeof part.text === "string");
}

/** Tools removed from Mira whose earlier calls remain in stored conversations: accepted as history, never offered (ADR-84, removed 2026-12-13). */
const RETIRED_TOOLS: readonly string[] = ["consultProcedure"];

function validInput(item: unknown, tools: readonly string[]): boolean {
  if (!isRecord(item)) return false;
  switch (item.type) {
    case "function_call":
      return onlyKeys(item, ["type", "id", "call_id", "name", "arguments"])
        && (item.id === undefined || typeof item.id === "string") && typeof item.call_id === "string"
        && typeof item.arguments === "string" && typeof item.name === "string" && (tools.includes(item.name) || RETIRED_TOOLS.includes(item.name));
    case "function_call_output":
      return onlyKeys(item, ["type", "call_id", "output"]) && typeof item.call_id === "string"
        && (typeof item.output === "string" || textParts(item.output, "input_text"));
    case "reasoning":
      return onlyKeys(item, ["type", "id", "encrypted_content", "summary"])
        && (item.id === undefined || typeof item.id === "string") && typeof item.encrypted_content === "string"
        && Array.isArray(item.summary) && item.summary.length === 0;
    case undefined:
    case "message":
      if (item.role === "assistant") return onlyKeys(item, ["type", "role", "content", "phase"]) && typeof item.content === "string"
        && (item.phase === undefined || item.phase === "commentary" || item.phase === "final_answer");
      if (!onlyKeys(item, ["type", "role", "content"])) return false;
      if (item.role === "system" || item.role === "developer") return typeof item.content === "string";
      return item.role === "user" && textParts(item.content, "input_text");
    default:
      return false;
  }
}

/**
 * The outbound request must be EXACTLY the declared Luna profile; anything else is refused before it can reach the provider. Checked on what is actually
 * about to be sent (URL, method, headers and body as the SDK built them), not on configuration values.
 */
export function checkResponsesRequest(model: string, url: string, init: { method?: string; headers?: unknown; body?: unknown } | undefined, cfg: { gatewayId: string; byokAlias: string; billing?: "byok" | "unified"; timeline?: boolean; workspace?: boolean; originals?: boolean; skillDraft?: boolean; documentProduction?: boolean; product?: boolean; largeDocuments?: boolean; records?: boolean; workspaceProfile?: WorkspaceProfile }): RequestCheck {
  const allowedTools: readonly string[] = cfg.workspace ? workspaceTools(!!cfg.originals, cfg.skillDraft, cfg.documentProduction, cfg.product, cfg.largeDocuments, cfg.records) : cfg.timeline ? TIMELINE_TOOLS : ACTIVE_TOOLS;
  const profile = cfg.workspace ? cfg.workspaceProfile ?? WORKSPACE_PROFILE : cfg.timeline ? TIMELINE_PROFILE : THINK_PROFILE;
  const vendor = thinkVendorModel(model);
  if (!vendor) return { ok: false, reason: "this model has no Responses route" };
  const unified = cfg.billing === "unified";
  if (!cfg.gatewayId || (!unified && !cfg.byokAlias)) return { ok: false, reason: "the gateway id and BYOK alias must be configured" };
  if (unified && cfg.byokAlias) return { ok: false, reason: "Unified Billing must not be combined with a BYOK alias" };
  if (url !== responsesUrl(cfg.gatewayId)) return { ok: false, reason: "only the configured gateway's OpenAI Responses endpoint is allowed" };
  if ((init?.method ?? "GET").toUpperCase() !== "POST") return { ok: false, reason: "only POST" };
  if (typeof init?.body !== "string") return { ok: false, reason: "the request body must be a JSON string" };
  let b: Record<string, unknown>;
  try { b = JSON.parse(init.body); } catch { return { ok: false, reason: "the request body is not JSON" }; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, reason: "the request body is not an object" };
  const h = new Headers(init.headers as HeadersInit | undefined);
  for (const bad of ["authorization", "x-api-key", "cf-aig-authorization"]) if (h.has(bad)) return { ok: false, reason: `the Worker must not send ${bad} (the gateway holds the provider key)` };
  if (unified) {
    // Unified Billing: no alias (a named alias without a stored key fails) and no no-wholesale (it forbids exactly this billing).
    if (h.has("cf-aig-byok-alias")) return { ok: false, reason: "cf-aig-byok-alias must be absent with Unified Billing" };
    if (h.has("cf-aig-no-wholesale")) return { ok: false, reason: "cf-aig-no-wholesale must be absent with Unified Billing" };
  } else {
    if (h.get("cf-aig-byok-alias") !== cfg.byokAlias) return { ok: false, reason: "cf-aig-byok-alias must be the configured OpenAI alias" };
    if (h.get("cf-aig-no-wholesale") !== "true") return { ok: false, reason: "cf-aig-no-wholesale must be true" };
  }
  if (h.get("cf-aig-skip-cache") !== "true") return { ok: false, reason: "cf-aig-skip-cache must be true" };
  if (h.get("cf-aig-max-attempts") !== "1") return { ok: false, reason: "cf-aig-max-attempts must be 1" };
  if (h.get("cf-aig-collect-log-payload") !== "false") return { ok: false, reason: "gateway payload logging must be disabled (cf-aig-collect-log-payload: false)" };
  if (b.model !== vendor) return { ok: false, reason: `the request must name ${vendor}` };
  if (!onlyKeys(b, ["model", "input", "max_output_tokens", "store", "include", "reasoning", "tools", "tool_choice", "stream"])) return { ok: false, reason: "unexpected Responses body field" };
  if (b.stream !== true) return { ok: false, reason: "stream must be true" };
  if (!Array.isArray(b.input) || !b.input.length || !b.input.every((item) => validInput(item, allowedTools))) return { ok: false, reason: "input must contain supported stateless Responses items" };
  if (b.store !== false) return { ok: false, reason: "store must be false" };
  const reasoning = b.reasoning;
  if (!isRecord(reasoning) || !onlyKeys(reasoning, ["effort"]) || reasoning.effort !== profile.reasoningEffort) return { ok: false, reason: `only reasoning effort ${profile.reasoningEffort} is allowed` };
  const max = b.max_output_tokens;
  if (!isCount(max) || max < 1 || max > profile.maxOutputTokens) return { ok: false, reason: `max_output_tokens must be an integer from 1 to ${profile.maxOutputTokens}` };
  const inc = b.include;
  if (!Array.isArray(inc) || inc.length !== 1 || inc[0] !== "reasoning.encrypted_content") return { ok: false, reason: "include must name reasoning.encrypted_content" };
  if (b.tool_choice !== undefined && b.tool_choice !== "auto") return { ok: false, reason: "only automatic tool choice is allowed" };
  const tools: unknown[] = Array.isArray(b.tools) ? b.tools : [];
  if (b.tools !== undefined && !Array.isArray(b.tools)) return { ok: false, reason: "tools must be a list" };
  const names = new Set<string>();
  for (const t of tools) {
    if (!isRecord(t) || !onlyKeys(t, ["type", "name", "description", "parameters", "strict"]) || t.type !== "function"
      || typeof t.name !== "string" || t.strict !== false || !isRecord(t.parameters)
      || t.parameters.type !== "object" || t.parameters.additionalProperties !== false
      || (t.description !== undefined && typeof t.description !== "string")) return { ok: false, reason: "only the declared function tool shape is allowed" };
    if (!allowedTools.includes(t.name) || names.has(t.name)) return { ok: false, reason: "unknown or duplicate function tool" };
    names.add(t.name);
  }
  return { ok: true, body: b, shape: { max_tokens: max, reasoning_effort: reasoning.effort, tools: [...names], messages: b.input.length, route: "openai-responses", store: false, summary: false } };
}
