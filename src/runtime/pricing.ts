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

// Workers AI (Think routing) prices, USD per million tokens, from the Workers AI pricing page read 2026-11-27 (neurons converted at the page's
// per-model USD figures). Workers AI reports no cache tokens. An unlisted model has no price: Think refuses to run it (no unaccounted fallback).
const WORKERS_AI_PRICES: Record<string, { input: number; output: number }> = {
  "@cf/openai/gpt-oss-120b": { input: 0.35, output: 0.75 },
  "@cf/openai/gpt-oss-20b": { input: 0.2, output: 0.3 }
};
export const hasThinkPrice = (model: string) => model in WORKERS_AI_PRICES;
export function thinkCostUsd(model: string, u: { inputTokens: number; outputTokens: number }): number | null {
  const p = WORKERS_AI_PRICES[model];
  return p ? (u.inputTokens * p.input + u.outputTokens * p.output) / 1e6 : null;
}
