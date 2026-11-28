# GPT-6-Luna integration: implementation and verification report (2026-11-28)

For independent acceptance (Codex). Scope: the owner's authorization to implement the prerequisites in `docs/research/gpt-6-luna-integration.md`, a shared inference boundary for `run` and Responses `fetch`, a Luna profile, pricing and usage accounting, real-SDK tests with fake bindings, targeted Windows portability fixes, and the development handoff. Decision record: ADR-21. Implementation commit: `d7cc9b5` (docs and handoff in the commit that follows it; see `git log`).

**Nothing was deployed. No paid model call, no network call to any provider, no new cloud resource, no credential read, request or change, no real data.** Status words: implemented / statically verified / locally exercised / Cloudflare runtime verified / paid model verified / blocked.

## 1. Status
| Item | Status |
|---|---|
| Shared metered boundary (`run` + `fetch`), route fences, outbound-request check, Responses usage parser, Luna pricing, profile mapping, gate and mode changes | **implemented; locally exercised** (Node and the real pinned Think SDK in workerd with fake bindings) |
| Behaviour against the real OpenAI/AI Gateway provider, the OpenAI BYOK credential, deployed Worker | **not verified; blocked** on the owner (credential) and on authorization (deploy, paid call) |
| E1 evidence preservation | **verified** (44 files byte-identical; 24/40, 21/40, 0/6 reproduced) |

## 2. What was built (all authorized items)
1. **Metered Responses fetch boundary.** `getAIBinding()` returns exactly `{ run, fetch }`. Both: re-check the runtime/Think gate; require the booked request bound to `activeTurn.requestId` (refuses SDK-scheduled continuations); run `admitInvocation` (fixed model, <= 5 invocations, earlier usage established, input <= 16k estimated tokens, projected cost <= the request reservation); write a durable `dispatched` row before the provider call; settle a call once. Route fences: a Luna agent cannot use `run`, a Workers AI agent cannot use `fetch`; no `gateway()` or raw handle exists; no fallback model. Case and experiment reservations, the outbox, idempotent settlement, stale-request closing and operator reconcile are the existing mechanisms, unchanged.
2. **Outbound request verified as sent** (`checkResponsesRequest`, tested with 41 deviations): see ADR-21 (2).
3. **Luna pricing and usage accounting.** Rates 0.10 / 0.01 / 0.125 / 0.50 USD per million (OpenAI model page, 2026-11-28); cached and cache-write fields per call (in-place `think_call` migration), counts-only usage object kept for inspection, first terminal event wins, strict field-meaning validation; unknown usage is never $0.
4. **Profile mapping.** `openai` provider options (effort `low`, `reasoningSummary: null`, `store: false`, `include: [reasoning.encrypted_content]`), 768 output tokens, no retries, the existing tool allowlist and typed contracts, approvals disabled; asserted on the request as sent.
5. **Real-SDK tests with fake bindings.** `scripts/think-rt/entry.ts` gains a fake AI Gateway reached by `binding.fetch` (service-binding `fetch`), scripted Responses streams (completed, incomplete, failed, no terminal event, duplicate terminal, HTTP errors, thrown errors, hang) and test-only raw-binding probes; `luna.test.mjs` has 15 tests (including an in-place migration test on a Durable Object created with the previous `think_call` schema).
6. **Dependency.** `@ai-sdk/openai` declared as `4.0.125` (exact); the lockfile root entry gained one line; no other change; `npm ci` resolves the same tree.

## 3. Tests (all local; no model, no network)
| Check | Clean clone (autocrlf=true, Store `python3` stub on PATH, `runs/` evidence copied) | Current checkout, as found | Current checkout, after refreshing tracked files |
|---|---|---|---|
| `typecheck`, `check` (dry-run build) | pass | pass | pass |
| `test:unit` (29) | 29/29 | 29/29 | 29/29 |
| `test:shim` / `test:selftest-shim` | 16/16 / 26/26 | 16/16 / 26/26 | 16/16 / 26/26 |
| `test:think-safety` (9, 2 new) / `test:accounting` (8) | pass | pass | pass |
| `test:think-responses` (14, new) / `test:luna-compat` (9) | pass | pass | pass |
| `test:e1r` (6) / `test:e1-preservation` (1) / `test:timeline-b` (11) | pass | pass | pass |
| `test:utilities` (28) | 28/28 | **1 failure** (Skill front matter has CRLF) | 28/28 |
| `test:utility-shim` (6) | pass | pass | pass |
| `test:think-rt` (39 = 24 existing + 15 Luna; real SDK in workerd) | 38/38 (run before the migration test was added) | not rerun in this state | 39/39 |
| `verify:e1-evidence` | 44 files verified | 44 verified | 44 verified |
Environment findings: the two earlier "failures" on this Windows checkout are fixed by code and configuration, not by changing tests: `python3` was the Microsoft Store stub (now found via `scripts/lib/python.mjs`; `verify-docx.py` uses `sys.executable`), and CRLF checkouts (now pinned LF by `.gitattributes`; a checkout made earlier needs the one-time refresh in `docs/development.md`, which was applied here: 224 files). "Current checkout, as found" means before that refresh. Not run (need a deployment): `test:studio-auth`, `test:studio-e2e`, `test:integration-*`, deployed selftest, `mode:*`.

### Requested scenarios and where they are tested
| Scenario | Test |
|---|---|
| streaming completion | luna.test.mjs "streaming completion" (usage from the terminal event, cached input priced once, both ledgers settled, raw counts kept) |
| incomplete streams | "incomplete (token cap) is billed ..." (billable, finish `incomplete:max_output_tokens`); "an interrupted stream (no terminal event)" (unknown, reservation kept, no retry); pure parser tests |
| provider errors | "provider failures ...": HTTP 500, HTTP 429, thrown error, `response.failed` without usage: one dispatch each, unknown spend, admission blocked; `response.failed` WITH usage is measured |
| missing / malformed usage | "completed stream without usage, and with malformed usage": missing, `total_tokens` mismatch, cached above input: unknown, never $0 |
| duplicate settlement | "a duplicated terminal event is counted once; redelivering the settlement does not double-count" (duplicate event, ack reset and outbox flush, both ledgers); call-level settle-once guard |
| interrupted requests | "no terminal event for 10 minutes ... closed from what was recorded: unknown" |
| unauthorized continuation / fallback | "a valid typed proposal parks ... approving starts NOTHING" (the SDK continuation is forced with the test-only bypass: zero provider calls); "the binding is metered on BOTH methods" (outside a turn neither method reaches the provider; binding keys are exactly `fetch`, `run`); "route fences"; "gateway id or BYOK alias missing"; "unpriced model refused" |
| effective outbound request | "the effective outbound request is exactly the declared Luna profile" (URL, method, headers, body in workerd) and the 41-case pure check |
| tool schemas | `test:luna-compat`: closed schemas, `strict:false`, allowlisted names, invalid arguments never reach `execute()` |

### Evidence that the tests can fail
Two real defects were found by these tests before they passed, and fixed: (1) settlement rebuilt the call rows without the cached/cache-write fields, so cached input was billed as plain input (observed: $0.000275 instead of $0.000206 in two luna tests); (2) fractional token counts were priced instead of rejected (`test-think-responses`). A third failure was a wrong assertion of mine (the test-only `unsafeApprove` also starts the $0 utility; the property under test is zero provider calls). The 24 pre-existing think-rt tests pass unchanged, i.e. the Workers AI route is not regressed. The new tests were not run against the pre-change code (the route did not exist there); the earlier investigation's tests (`test:luna-compat`) showed the old binding failing closed.

## 4. Decisions to confirm in review
- **Cache-write upper bound.** Whether the provider reports cache-write tokens is unknown; until reported, non-cached input is priced at $0.125 (at most +25% on that part). The raw numeric usage object is stored so the first paid run settles the question.
- **Mandatory explicit alias** (`MIRA_THINK_BYOK_ALIAS`, no default) and request-level alias check: stricter than the Anthropic route, which defaults to `default`.
- **Request check is a deny-list of dangerous fields plus exact checks of the profile fields**, not an allowlist of all body keys (`tool_choice`, `text`, `parallel_tool_calls`, `truncation` pass). Tightening to an allowlist is suggested once the real request is observed.
- **`mode:think` always sets `MIRA_THINK_MODEL`** (default the baseline) so a Luna deploy cannot silently persist into the next mode.
- **Unsuccessful HTTP answers from the provider count as unknown spend** (conservative; consistent with Workers AI), even where a provider would not bill a rejected request.
- `.gitattributes` pins LF for `skills/ src/ scripts/ evals/ docs/experiments|reviews/ *.py *.sh`; `*.md` elsewhere and `package*.json` are untouched. No file content changed.

## 5. Not verified
Parameter acceptance by OpenAI (`reasoning.effort`, `store:false`, `include`, function tools with these options); the real usage field names and cache-write reporting; the gateway accepting the keyless binding path with a BYOK alias; the OpenAI credential and alias; provider billing; the deployed Worker (`mira-dev` runs an older build); streaming back-pressure and cancellation by a real consumer; behaviour under real latency.
