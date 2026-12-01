// Model prices (USD per million tokens), verified against the platform pricing page on 2026-11-27. The guard uses the 1-hour
// cache-write rate (the more expensive one) so estimates err high. Haiku 5.5 has a >100k-token-prompt tier; per-request prompt
// size is not available from summed usage, so the higher tier is assumed. An unknown model has no price: paid execution refuses it.
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

const PRICES: Record<string, { input: number; output: number; cacheWrite1h: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite1h: 4, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite1h: 8, cacheRead: 0.2 },
  "claude-haiku-5-5": { input: 0.5, output: 2.5, cacheWrite1h: 1, cacheRead: 0.05 }
};

export const hasPrice = (model: string) => model in PRICES;

/** Estimated cost in USD, or null for a model without a known price. An ESTIMATE, not provider billing. */
export function estimateCostUsd(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (u.inputTokens * p.input + u.outputTokens * p.output + u.cacheCreationTokens * p.cacheWrite1h + u.cacheReadTokens * p.cacheRead) / 1e6;
}

/**
 * The guard's decision, as a pure function (used by the real guard and by the simulated tests): abort when the estimate reaches the
 * limit, or fail closed when usage is still unreadable after the grace period. Estimates can lag an in-flight request, so this is
 * not a hard dollar cap.
 */
export function guardDecision(costUsd: number | null, limitUsd: number, msSinceStaged: number, graceMs: number): "budget_limit_reached" | "usage_unavailable" | null {
  if (costUsd !== null) return costUsd >= limitUsd ? "budget_limit_reached" : null;
  return msSinceStaged > graceMs ? "usage_unavailable" : null;
}

// Think routing prices, USD per million tokens. An unlisted model has no price: Think refuses to run it (no unaccounted fallback).
// - Workers AI rows: from the Workers AI pricing page read 2026-11-27 (neurons converted at the page's per-model USD figures). No cache tokens are reported.
// - openai/gpt-6-luna: OpenAI model page read 2026-11-28 (Standard processing): input 0.10, cached input 0.01, cache writes 0.125, output 0.50. Prompts above 272K
//   input tokens are billed at 2x input / 1.5x output: that tier is NOT priced here (Mira caps input far below it), so a larger reported input is UNKNOWN spend.
//   Batch/Flex (50%) and Fast (2x) are never requested; the boundary refuses a request that names a service tier.
// - openai/gpt-6.2-sol: OpenAI pricing page read 2026-12-01 (Standard, short context <= 272K input): input 2.00, cached input 0.10, 30-minute
//   cache writes 2.50, output 10.00. Above 272K input every rate changes (2x input and cache, 1.5x output): not priced, so UNKNOWN spend.
// Cache writes (both models): the prompt-caching guide (read 2026-12-01) makes "30m" the default lifetime at 1.25x input; "12h" (2.5x) only when
// a request sets prompt_cache_options.ttl. The outbound request check never allows prompt_cache_options, and the usage parser treats any
// reported ttl_12h_tokens as unestablished usage. A call without a reported write count prices all uncached input at the write rate.
export type ThinkRoute = "workers-ai" | "openai-responses";
interface ThinkPrice { route: ThinkRoute; input: number; output: number; cachedInput?: number; cacheWrite?: number; maxPricedInput?: number; vendorModel?: string }
const THINK_PRICES: Record<string, ThinkPrice> = {
  "@cf/openai/gpt-oss-120b": { route: "workers-ai", input: 0.35, output: 0.75 },
  "@cf/openai/gpt-oss-20b": { route: "workers-ai", input: 0.2, output: 0.3 },
  "openai/gpt-6-luna": { route: "openai-responses", vendorModel: "gpt-6-luna", input: 0.1, output: 0.5, cachedInput: 0.01, cacheWrite: 0.125, maxPricedInput: 272_000 },
  "openai/gpt-6.2-sol": { route: "openai-responses", vendorModel: "gpt-6.2-sol", input: 2, output: 10, cachedInput: 0.1, cacheWrite: 2.5, maxPricedInput: 272_000 }
};
export const hasThinkPrice = (model: string) => Object.hasOwn(THINK_PRICES, model);
export const thinkRoute = (model: string): ThinkRoute | null => (hasThinkPrice(model) ? THINK_PRICES[model]!.route : null);
/** The provider's own model id for a gateway route (what the request body must name), or null. */
export const thinkVendorModel = (model: string): string | null => (hasThinkPrice(model) ? THINK_PRICES[model]!.vendorModel ?? null : null);

export interface ThinkUsage {
  /** Total input tokens as the provider reports them. For the Responses API this INCLUDES the cached tokens (cached is a subset, not an addition). */
  inputTokens: number;
  /** Total output tokens. For the Responses API this INCLUDES reasoning tokens (reasoning is a subset, never added again). */
  outputTokens: number;
  cachedInputTokens?: number;
  /** Tokens written to the cache, only when the provider reports them; undefined = not reported. */
  cacheWriteTokens?: number;
}

/**
 * Estimated cost in USD at list price, or null when it cannot be established (unpriced model, malformed counts, input beyond the priced tier).
 * Input is split cached / cache-written / other. When the provider does not report cache-write tokens, ALL non-cached input is priced at the cache-write
 * rate: an upper bound (at most 25% above the plain input rate for Luna), chosen so an estimate can only err high.
 */
export function thinkCostUsd(model: string, u: ThinkUsage): number | null {
  if (!hasThinkPrice(model)) return null;
  const p = THINK_PRICES[model]!;
  const cached = u.cachedInputTokens ?? 0, written = u.cacheWriteTokens ?? 0;
  if (![u.inputTokens, u.outputTokens, cached, written].every((n) => Number.isInteger(n) && n >= 0) || cached + written > u.inputTokens) return null;
  if (p.maxPricedInput !== undefined && u.inputTokens > p.maxPricedInput) return null;
  const plain = u.inputTokens - cached - written;
  const plainRate = u.cacheWriteTokens === undefined && p.cacheWrite !== undefined ? p.cacheWrite : p.input;
  const usd = plain * plainRate + cached * (p.cachedInput ?? p.input) + written * (p.cacheWrite ?? p.input) + u.outputTokens * p.output;
  return usd / 1e6;
}
