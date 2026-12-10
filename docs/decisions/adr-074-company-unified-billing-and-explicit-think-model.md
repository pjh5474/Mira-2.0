# ADR-74 Company environment: Unified Billing for Think and Writer, and an explicitly named Think model (owner decisions, 2026-12-07)

**Context.** The owner created the AI Gateway `mira-gateway` in the company account and bought $10 of Unified Billing credits. The company environment uses no provider keys. The owner prefers GPT-6.2 Sol for document-oriented Think work and keeps GPT-6 Luna as the lower-cost alternative.

The Think request guard required a BYOK alias and `cf-aig-no-wholesale: true` on every OpenAI Responses request. Cloudflare's documentation (read 2026-12-07) says:
- `cf-aig-no-wholesale: true` forbids Unified Billing fallback, and the request then fails with error 2044;
- a named alias that has no stored key fails instead of falling back (error 2040, observed 2026-12-04).

So the guard made Unified Billing impossible for Think.

**Decision.**
- **Think billing is an explicit choice**, `MIRA_THINK_BILLING`:
  - **`byok`** is the default when the variable is unset. It is unchanged: the configured alias and `cf-aig-no-wholesale: true` are both required.
  - **`unified`**: the request guard requires both headers to be **absent**, and a configured alias is refused as ambiguous.
  - Every other guard is unchanged:
    - the gateway and endpoint;
    - no provider credential header;
    - no cache;
    - one attempt;
    - payload logging off;
    - `store: false`;
    - the allowed body fields, tools and profile limits.
  - Status reports `thinkBilling`, and the post-deploy check compares it.
  - `mode.mjs` takes either `--unified-billing` or `--byok-alias <name>`, never both.
- **The Writer needs no change.** Its Anthropic request carries only the gateway token (`cf-aig-authorization`). The harness egress strips the CLI's placeholder `x-api-key`. `MIRA_BYOK_ALIAS` stays unset, and the Writer never sends `cf-aig-no-wholesale`. With no stored key and *Require provider credentials* off, the gateway serves the request from Unified Billing credits.
- **The Think model is named explicitly in the company environment.** `product-think` and `product-live` with `--env company-dev` require `--model`, so no preset default is ever used there. The company's intended model for document work is `openai/gpt-6.2-sol`; `openai/gpt-6-luna` stays selectable. The code-level default for the personal environment is unchanged (Luna, ADR-46).
- **Sol's reservations are unchanged from ADR-46:** $2.00 per request, $4.00 Think case cap, $4.00 experiment cap.
  - *Amendment (2026-12-10, owner-approved for kr-sol-1):* on company-test (`TEST`) only, `product-think` may also deploy a Sol experiment cap of **$5.00** (`EXPERIMENT_CAPS_USD`), so that R2's 25 turns each keep the $2.00 reservation. The request and case reservations are unchanged. Every other target and mode accepts only $4.00, at deploy time (`evaluationCapProblems`) and in the runtime gate (`envelopeCapReady`). [kr-sol-1 runbook](../experiments/kr-sol-1-execution.md)
  - The Cloudflare catalog prices match the pricing table (short context, per 1M tokens: input $2.00, cached input $0.10, cache write $2.50, output $10.00).
  - The long-context tier stays unpriced, so it counts as unknown spend.
  - Because two Sol requests are protected in the case budget ($4.00), a product-live case budget of **$6.00** keeps the Writer's $2.00.

**Not changed:**
- Writer, Reader and Judge;
- the profile limits;
- the admission and settlement rules;
- BYOK for the personal environment;
- company account isolation.

Unified Billing is used only in the company environment, by its preset flags.

**Verification.**
- **Unit and contract tests:** request guard, gate, mode variables, the post-deploy check and the explicit-model rule.
- **Real pinned SDK in workerd:** the Unified Billing request carries no alias, no `cf-aig-no-wholesale` and no provider key, and the ambiguous configuration never reaches the provider.
- **Read-only company dry runs** of the Sol presets passed.
- **Not established:** no paid request has run, so Unified Billing for Sol, Luna and Sonnet is not yet established in practice. The first request of the authorized smoke test establishes it.

## Company smoke follow-up (2026-12-07)

The observed Sol requests used Unified Billing. The full Think turn failed after saving a proposal. The investigation and two local reproductions are recorded in the [handoff](../handoff.md#company-sol-smoke-follow-up-2026-12-07-paused-before-reactivation).

- **Preset.** The owner needs the simulated Writer to have case budget in a future Sol smoke. The existing per-role ledger already protects $4.00 for Think and computes the Writer reservation from the shared case ceiling. The $2.00 default leaves the Writer no room. The preset now accepts an explicit `--writer-case-usd` amount using the existing `MIRA_BUDGET_TASK_USD` variable and checks it against the deployed status when specified. The smoke value is $6.00. The default stays $2.00, the Writer stays in Echo and the Sol request, case and experiment limits retain their values.
- **Proposal display.** The owner needs to distinguish a saved proposal from authorized production. The conversation API already returns `unavailable` when the proposing turn is ineligible and supplies no execution contract. The frontend now uses that state to keep the proposal readable at the proposal stage. The browser verifies the absence of approval controls and Writer progress. The existing server-side refusal still precedes any Writer reservation.
- **Gateway metadata.** Use `MIRA_ENV=company-dev` for the existing label. The same Worker supplies the label to Think Gateway requests and Writer egress. Cloudflare supplies `cf.script_name`.

The preset and UI changes reuse existing configuration and API fields. Local verification covers the preset and UI. The company Workers Logs later confirmed a pre-dispatch input estimate of 32,743 against the 32,000 limit. [ADR-75](adr-075-sol-standard-workspace-context.md) records the profile correction. Reactivation remains paused for separate authorization of a synthetic smoke.
