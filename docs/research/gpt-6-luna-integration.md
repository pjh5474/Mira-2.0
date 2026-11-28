# GPT-6-Luna integration investigation (2026-11-28)

**Status update 2026-11-28 (ADR-21): the prerequisites in section 7 are implemented and locally exercised; sections 1-6 below are the investigation as it stood before that work and are kept as written (the "today" statements describe the pre-implementation code). Results: `docs/reviews/2026-11-28-luna-integration-report.md`.**

Scope: owner's model-strategy update (Luna preferred general-purpose candidate; Sonnet 5.5 stays for the Claude Code document workflow; Jev stays a specialized candidate; gpt-oss-120b becomes the comparison baseline). **Investigation and non-LLM tests only. No deploy, no paid call, no credential read or change, no dependency added, no production code changed.** Nothing here is Cloudflare-runtime or paid-model verified.

## 0. Prerequisite: the code-review remediation is complete
All remediation commits (fced4e4..d175e1c) were re-verified in a fresh `npm ci` on 2026-11-28: `tsc`, dry-run build, unit 29/29, shim 16/16, selftest-shim 26/26, think-safety, accounting, e1r, e1-preservation (24/40, 21/40, 0/6), timeline-b, utilities (28), utility-shim, think-rt 24/24 (real SDK in workerd with a fake Workers AI). Two suites fail **only** on this Windows checkout, for environment reasons that are not defects: `python3` is the Microsoft Store stub (F6 verify-docx tests, 2 of 29) and `core.autocrlf` gives Skill files CRLF (one utilities test). Both pass on an LF clone with a real `python3` on PATH. Still open by design (unchanged): P2-05 approval binding, P2-09 per-actor access, the items in `limitations.md`.

## 1. What the owner's facts check against (sources read 2026-11-28)
Official OpenAI model page (`developers.openai.com/docs/models/gpt-6-luna`): id `gpt-6-luna`; input $0.10, cached input $0.01, **cache writes $0.125**, output $0.50 per 1M tokens (Standard); prompts above 272K input tokens cost 2x input and 1.5x output (irrelevant at Mira's 16k input ceiling); Batch/Flex 50%, Fast 2x; reasoning effort `none|low|medium|high|xhigh|max`, **default `medium`**; Responses and Chat Completions both supported; function calling with reasoning in Chat Completions only at effort `none`; the page recommends Responses for function calling. Context 1.05M, max output 128k. Retention periods are not stated on that page. The owner's price and API statements are confirmed. "Cheaper than gpt-oss-120b" holds at list price (Workers AI table in `pricing.ts`: $0.35 in / $0.75 out). The cache-write rate was not in the owner's note and matters for accounting (section 4).

## 2. Two routes through the pinned stack, and which one works
Verified by reading `agents@0.34.1` (`agents/models/ai-sdk`), `workers-ai-provider@4.0.1`, `@cloudflare/think@0.24.0` and `@ai-sdk/openai@4.0.125` in `node_modules`:

| Route | How Think/agents sends it | API | Passes through Mira's metered binding? |
|---|---|---|---|
| A. Slug `getModel() => "openai/gpt-6-luna"` | `binding.run(slug, body, { openaiEndpoint: "/v1/chat/completions", gateway })` (the endpoint is hard-coded in the SDK) | **Chat Completions only** | Yes (`run`), but reasoning plus tools is rejected by the provider unless effort is `none` |
| B. Vendor model: `getModel() => createAI({ binding, id, ... })(createOpenAI({ apiKey: "unused" }).responses("gpt-6-luna"))` | `binding.fetch("https://workers-binding.ai/ai-gateway/gateways/<id>/openai/v1/responses", ...)` ("provider-native path") | **Responses** | **No.** Today's `getAIBinding()` returns only `{ run }`; `fetch` is absent |

Conclusion: the Responses API (needed for reasoning with function calling) is reachable only through route B. Think accepts a `LanguageModel` from `getModel()` (types in `index-DIQ9oY1t.d.ts`), so no Think fork or new agent loop is needed.

## 3. Inference-boundary enforcement (the main finding)
ADR-19's guarantee, "every provider call needs a booked request bound to the current turn", is implemented in `ProjectAgent.getAIBinding()` and covers only `binding.run`. Route B bypasses `run`. Verified without any network (`npm run test:luna-compat`):
- With today's binding (`{ run }` only) a Luna Responses model **fails closed**: the call throws and the provider sees zero requests. So switching `MIRA_THINK_MODEL` cannot silently spend; the gate also refuses an unpriced id (`no price known`).
- A naive fix (passing the raw binding, or adding a pass-through `fetch`) would **remove the guarantee**. The required design is a metered `fetch` that applies the same admission as `#invoke` before forwarding: mode re-check, booked request bound to `activeTurn.requestId`, per-invocation cost admission, a durable `dispatched` row first, usage read from the provider's terminal event, unknown spend when absent. A throwaway prototype (`scripts/lib/luna-boundary.mjs`, test-only) shows the shape and passes: refusal = zero provider calls; usage recorded; no-usage stream and HTTP error recorded as such.
- The agent must hand the same metered binding to `createAI`. Approval continuations and SDK-scheduled turns then remain refused as in ADR-19.

## 4. Request shape, tool schemas, usage (what the SDK would actually send)
Tests assert on the recorded outbound request (real `agents`, real `@ai-sdk/openai`, fake binding):
- **Credentials:** no `Authorization` or `x-api-key` leaves the Worker (the placeholder key is stripped; the gateway holds the provider key). Headers that must be set deliberately: `cf-aig-byok-alias`, `cf-aig-skip-cache: true`, `cf-aig-max-attempts: 1`, `cf-aig-metadata`, and **`cf-aig-collect-log-payload: false`**. Caution: `createAI`'s `collectLog` option maps to `cf-aig-collect-log`, which per Cloudflare's logging docs may drop the whole log entry (and the docs disagree on this); Mira's existing hardening uses the `-payload` header, so it must be passed as a vendor-level header (verified to pass through).
- **Defaults that must be overridden:** with `reasoningEffort` set the SDK also asks for `reasoning.summary: "detailed"` (set `reasoningSummary: null`: summaries cost output tokens and conflict with "no reasoning text stored"); `store` is not set by the SDK, so the provider default applies (set `store: false` and `include: ["reasoning.encrypted_content"]` so reasoning survives tool turns without server-side retention). The provider-options key is `openai`, not today's `workers-ai`. The Luna default effort is `medium`; Mira's profile (`low`) must be sent explicitly.
- **Tools:** `listCaseFiles`, `startUtility` go out as `type: function` with closed schemas (`additionalProperties: false`) and `strict: false`. Strict mode is not usable for `startUtility` (optional `queries`), so Mira's own validation (closed zod schema, `authorizeAction`, `normalizeThinkInput`) remains the gate; tested: arguments outside the schema never reach `execute()`. A tool round trip (`function_call` then `function_call_output`) and summed usage work.
- **Usage:** the Responses terminal event maps to input 1000 / cached 600 / non-cached 400 / output 300 (of which reasoning 200; reasoning is **inside** output, not additive). Cost = 400 x 0.10 + 600 x 0.01 + 300 x 0.50 per million. Current accounting (`thinkCostUsd`, `SseUsage`, `resultUsage`) parses Workers AI `prompt_tokens/completion_tokens` and has **no cached-input rate**; it would mis-parse Responses events and, if extended naively, over- or under-count. **Open:** the $0.125 cache-write rate. It is not known whether the provider reports cache-write tokens separately; until measured, admission estimates should price non-cached input at $0.125 (conservative) and settlement should record the reported figures and flag the assumption.
- **Failures:** a 429 is dispatched exactly once with `maxRetries: 0`; a gateway error envelope (e.g. provider or alias not configured) surfaces as an error; a completed stream without a `usage` object yields no token counts, which the existing `finalCost` classification treats as unknown spend.

## 5. Credential availability
- Present locally (`.dev.vars`, names only): `ANTHROPIC_API_KEY`, `AI_GATEWAY_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID` (and a stray `TYPESAFE_API_KEY`, `ADMIN_USER_IDS`). `.dev.vars` is git-ignored. The existing `MIRA_BYOK_ALIAS` (default `default`) is the **Anthropic** alias.
- **Not established:** whether the gateway holds an OpenAI key (BYOK) or Unified Billing is funded; which alias; whether the binding path (`env.AI`, keyless in-Worker) is accepted by an authenticated gateway. These can only be confirmed in the Cloudflare dashboard or by a real call; no call was made. A separate `MIRA_THINK_BYOK_ALIAS` is proposed so the Anthropic alias is never reused for OpenAI.
- Data handling: the retention terms for OpenAI via the gateway are not established; request `store:false`, payload logging off, and synthetic data only remain the controls.

## 6. What is and is not verified
| Item | Status |
|---|---|
| Luna price and API facts | confirmed from the official OpenAI model page (not from a billed request) |
| Request shape, headers, tool schemas, usage arithmetic, retry behaviour, fail-closed behaviour | locally exercised (Node, fake binding): 11 tests |
| Metered fetch boundary | prototype only; not in the Worker; not tested in workerd with Think |
| Real provider acceptance of `reasoning.effort`, `store:false`, `include`, tools; real usage fields; cache-write reporting | **unverified** (needs a paid call) |
| Gateway credential for OpenAI, alias, authenticated-gateway behaviour | **unverified / blocked on the owner** |
| Think turn end-to-end with a `LanguageModel` from `getModel()` and a metered `fetch` | not built; needs the `test:think-rt` harness extended (fake gateway `fetch`) |

## 7. Implementation prerequisites for the experiment (each needs authorization; none is done)
1. Metered `fetch` on the binding handed to `createAI`, same admission and durable dispatch rows as `#invoke`; Responses-event usage parser; extend `test:think-rt` with a fake gateway `fetch` and re-run the 24 existing tests.
2. Pricing: a Luna entry with cached-input and cache-write rates (list price, source and date recorded), conservative admission, generalised `thinkCostUsd`; the gate keeps refusing unpriced ids.
3. Profile mapping per provider (`openai` options: effort low, summary null, store false, include encrypted reasoning, 768 max output tokens) asserted against the effective outbound request, as for gpt-oss.
4. **Dependency decision:** `@ai-sdk/openai@4.0.125` is already in the lockfile (peer of `workers-ai-provider`, installed by `npm ci`) but is not declared in `package.json`; using it from Mira code means declaring it. Authorization needed; no new package or version is implied.
5. Owner: OpenAI key stored in the gateway (BYOK) under an alias, or Unified Billing; the alias and gateway id; confirm Luna availability on that gateway.
