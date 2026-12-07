# ADR-75 Standard Sol workspace input limit

**Date** 2026-12-07. **Status** Implemented locally for separate synthetic-smoke authorization.

## Requirement and evidence

The standard Sol workspace needs room for multi-document CRA work. Company Workers Logs confirmed that `mira-company-dev` version `46c6f8d8-cf15-420d-8d0b-5da6a4818c2b` refused a continuation for submission `6f177520-495d-4390-b769-6bef3a7e0de5` with `inference refused: input too large (about 32743 tokens; limit 32000)`. The refusal preceded Gateway dispatch. The earlier Sol calls used Unified Billing. Mira saved a proposal and settled Think at $0.063216 with `error`. Writer admission did not occur. [Investigation record](../handoff.md#company-sol-smoke-follow-up-2026-12-07-paused-before-reactivation)

The ceiling is a Mira profile setting inherited from Timeline. The pinned Think and AI SDKs already assemble and run the tool loop. Mira admits each stateless Responses request using `ceil(JSON.stringify(body).length / 2)`, where length counts JavaScript UTF-16 code units. The checked body includes the system prompt and tool schemas, the authorized exchange selected by Mira, the new prompt and the accumulated tool calls and results included by the SDK. Reused context counts again on each dispatch. The estimate includes JSON syntax and wrappers and can diverge in either direction from provider token counts. The existing runtime test checks the serialized continuation and finds one result for the proposal call. No redundant result encoding was identified that justifies changing the tool loop. [Responses request](https://developers.openai.com/api/reference/resources/responses/methods/create) · [Think harness](https://developers.cloudflare.com/agents/harnesses/think/)

## Decision

Set the standard Sol workspace ceiling to **128,000 estimated input tokens per call** and verify it in the mode script's status contract. Standard Luna stays at 32,000 and the explicitly selected extended profile retains 80,000 for both models. The standard workspace keeps 16 steps, 12 reader selections, 3,072 output tokens per call, low reasoning effort and a 120-second deadline. The final step remains tool-free. Think keeps its $2.00 reservation, $4.00 Think case and experiment caps, and zero retries. The next Sol smoke uses the shared case ceiling of $6.00, including $4.00 protected for Think. The Writer is simulated. Approval still requires an eligible settled, answered Think turn and the current proposal and execution contract.

Setting the existing extended profile would also alter the step, reader, output and time limits. Retaining the old profile is the lower-change option, but it repeats the proven refusal. The model-specific standard workspace limit reuses the existing setting and meter without coupling context capacity to the number of invocations or raising budgets. Continuing near the ceiling depends on measured prior spend. The dollar guard may terminate the turn before it reaches 16 steps.

## Cost envelope

Sol Standard short-context rates per million tokens are $2.00 ordinary input, $0.10 cached input, $2.50 for 30-minute writes and $10.00 output. Mira conservatively uses $2.50 for every estimated input token in a new call and assumes the full output allowance. Named retention overrides remain outside the request profile. Actual input above 272,000 is outside Mira's priced tier and cannot support another invocation with known usage. [Sol rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) · [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)

| Scenario | Conservative projected cost |
|---|---:|
| One call at the old 32,000 limit with 3,072 output tokens | $0.11072 |
| Sixteen calls at the old limit | $1.77152 |
| One call at the new 128,000 limit with 3,072 output tokens | $0.35072 |
| Sixteen calls growing evenly from 8,000 to 128,000 input, full output for each | $3.21152 |
| Sixteen calls at the new limit | $5.61152 |

Five calls at the new limit and modeled worst-case usage total $1.75360. The sixth would bring the projection to $2.10432 and is refused. For all 16 calls with full output and no cache reads, the $2.00 reservation fits 603,392 cumulative input tokens, or 37,712 average per call. A reservation that covered sixteen calls at the new ceiling would need at least $5.61152 per request under these assumptions, with at least $11.22304 per Think case and experiment to preserve capacity for two such bookings. This smoke retains the existing reservation and admits larger calls conditionally. The admission contract uses the next request's local estimate and the prior calls' provider usage. It is an estimate of spend at modeled rates, and the final call can settle above its projection if actual usage differs.

## Acceptance

The original synthetic oversized continuation must reach the mock provider and finish with an executable proposal that requires explicit approval. One estimate above the new ceiling must fail before dispatch. At-limit and just-over boundary checks must preserve monetary and invocation refusals. The measured-cost stream-failure control must still leave a saved proposal unavailable. The status contract must reject the previous Sol ceiling and validate the shared Writer case ceiling. Local verification uses synthetic fixtures and the pinned SDK. A separately authorized synthetic smoke is needed to measure actual provider token counts and workflow completion.

The regression test reproduced the refusal at about 44,379 tokens on the old profile. The revised profile completed that turn and ran the simulated Writer only after explicit approval. An estimate of 152,179 still failed before dispatch. Both failing runs kept their saved proposals unavailable. Five focused `workerd` tests passed, along with the accounting, Think safety and Product suites and typecheck. The offline company preset returned the expected flags and budgets.
