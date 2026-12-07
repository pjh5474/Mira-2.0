# ADR-46 Configurable primary agent model

Workspace turns accept a primary model from an explicit allow-list, `PRIMARY_MODELS` in `think-accounting.ts`, mirrored in `scripts/lib/mode-vars.mjs`. A model qualifies only with a verified price row and the OpenAI Responses route. Local only, not deployed (2026-12-01).

| Model | Request reservation | Think case cap | Experiment cap |
| --- | --- | --- | --- |
| `openai/gpt-6-luna` (default) | $0.10 | $0.30 | $0.30 (unchanged) |
| `openai/gpt-6.2-sol` | $2.00 | $4.00 | $4.00 |

- **Pricing (official, read 2026-12-01).** Sol, Standard tier, short context, per 1M tokens: input $2.00, cached input $0.10, 30-minute cache write $2.50, output $10.00. Above 272K input tokens every rate changes, so that tier stays unpriced and counts as unknown spend.
  - **Cache retention.** The prompt-caching guide makes the 30-minute lifetime the default for GPT-5.6 and later (1.25× input). The 12-hour lifetime (2.5×) applies only when a request sets `prompt_cache_options.ttl`.
  - **Why the 30-minute rate is safe to use.** Mira's outbound check refuses `prompt_cache_options` and `prompt_cache_retention`, so every run uses the 30-minute default, and each run records it as `cacheRetention`. The usage parser treats any reported `ttl_12h_tokens` as unestablished usage, never as a low price.
  - **The pinned SDK already supports Sol.** `@ai-sdk/openai` 4.0.125 lists `gpt-6.2-sol` for the Responses endpoint, with efforts low to max and developer system messages. No dependency changes.
- **Conservative admission.** Each call is admitted against the run's own reservation, using measured prior usage plus the worst case for this call, with all uncached input priced at the write rate. For Sol at 48,000 input and 4,096 output tokens that worst case is about $0.161 per call.
- **One model per run.** The booked model is fixed per run. Every invocation re-checks it: `admitInvocation` requires the run's model, and the turn check refuses a deployment whose configured model differs.
- **Model-aware reservations.** Each run records its vendor model, route, profile limits and reservations in its booked configuration. Reader and produced-draft authorization compare the booked reservation with the configured model's request amount.
- **Protected Think allocation.** Writers can use the case budget only after `maxRequests` × the request reservation of the case's own Think runs is set aside: $0.20 for Luna, as before, and $4.00 for Sol.
- **Mode script.** `mode:think --model openai/gpt-6.2-sol` requires `--workspace`, the $4.00 experiment cap and a BYOK alias. Timeline and routing stay Luna or Workers AI only.
- **Unchanged:** the profile limits, which are the same for both models (24 steps, 16 reads, 48,000 estimated input and 4,096 output tokens per call, 240 s, low effort); no fallback, retry or service tier; unknown usage stays unknown.
