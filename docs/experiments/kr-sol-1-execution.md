# kr-sol-1: execution runbook

**Status (2026-12-10): Gate 1 complete and owner-accepted (`ac76c5c`); Gates 2 and 3 not started.** The evaluation organization, the registry and 26 conversations exist on company-test ([org](../../runs/kr-sol-1/registry/org.json), [isolation checks](../../runs/kr-sol-1/registry/isolation-2.json)). No AI Search resource, index, deployment or paid call exists, and nothing is pushed. Every step below waits for the owner approval named at its gate. Owner decisions: R2 with A → B → B → A, trigram tokenizer, keyword match mode `and`, 0.4 threshold, reranking and cache off, public endpoints disabled, K08 kept as a distractor, narrow alternative coverage. [Readiness report](kr-sol-1-readiness.md) · [Paired procedure](../../evals/knowledge-retrieval/paired-sol.md)

## Implementation candidate

Both arms deploy one recorded candidate. `runs/kr-sol-1/candidate.json` holds the git tree hashes of `src`, `wrangler.jsonc`, `package.json`, `package-lock.json`, `scripts/mode.mjs` and `scripts/lib`. `converse.mjs run` refuses a block if any of these differs from the record or has uncommitted changes. The candidate adds:

| Change | Where | Effect |
| --- | --- | --- |
| Effective knowledge-search status | `src/product/knowledge-search.ts`, `src/studio/api.ts` (`thinkKnowledgeSearch`) | Reports the selection identities and whether the gate and binding make search effective. Shows no content. |
| Evaluation trace | `src/agents/project-agent.ts` (`transcript`), `src/product/api.ts` (`GET …/conversations/<id>/trace` and `…/trace/<think run>`) | The signed-in user's own conversation only, through the Product authorization and delivery fence. Served only on company-test with the `TEST` indicator **while a Think experiment is deployed**; Echo, company-dev and Production answer 404. Returns tool inputs (queries), each `findDocuments` result as `contentSearch` plus returned version IDs, and a settled turn's full reply past the 4,000-character preview. Operator routes still refuse Product cases. |
| Sol experiment cap | `src/runtime/think-accounting.ts`, `scripts/lib/mode-vars.mjs`, `scripts/mode.mjs` (`EXPERIMENT_CAPS_USD`, `evaluationCapProblems`) | Owner-approved 2026-12-10: on company-test (`TEST`), `product-think` may deploy a Sol experiment cap of $5.00. Everywhere else only $4.00 is accepted, both at deploy time and in the runtime gate. Luna stays $0.30, and the request ($2.00) and case ($4.00) reservations are unchanged. Recorded as an amendment to ADR-74. |
| Deployment option | `scripts/mode.mjs`, `scripts/lib/mode-vars.mjs` | `product-think --knowledge-search <readiness.json>`, on company-test only. Accepts only a ready report for the same experiment. Writes a derived one-deploy config that holds the binding and the variable, then deletes it. Every deploy verifies the effective selection: exact for arm B, off for arm A and for Echo. |
| Coverage checker | `scripts/knowledge-rag-readiness.mjs` | Adds the frozen settings, the namespace and the private-endpoint rule. Alternative coverage applies only when the service omits `chunks_count`: the item needs a verification search that returns its own key with text. A missing count alone is never enough. A count of 0 is never accepted. |
| Harness | `runs/kr-sol-1/` | `plan.json` (frozen), plus registration, index lifecycle, runner, local Reader check, analysis and blind packets |
| Tests | `scripts/test-knowledge-eval.mjs` (16 cases), `scripts/test-product.mjs` (trace route gate), `scripts/think-rt/product-discovery.test.mjs` (trace contents in workerd) | Offline |

Checked-in `wrangler.jsonc` still has neither the binding nor the variable. Without `--knowledge-search`, every deploy verifies that search is off.

**Offline verification (2026-12-10).**

| Check | Result |
| --- | --- |
| Typecheck | clean |
| `test:knowledge-eval` | 16/16, including the cap scope: $5 only for company-test `product-think`, and refused for company-dev, Production and `product-live` |
| `test:product` | 70/70 |
| `test:think-safety` | 18/18 |
| `test:unit` | 52/52 |
| Product workerd suites (discovery, evidence, native context, specialist, staging) | 43/43. Includes a full reply over the 4,000-character preview, whose `chars` equals the view's `replyChars`. Includes the trace: exact queries, `hybrid` with returned versions, and a rejected candidate (`hybrid` in activity, `empty` in the output) |
| `mode.mjs` end-to-end dry run, arm B, the exact Gate 3 command at $5 with a mock ready report | Passed: real login, target, secret and quiescence checks, then `wrangler --dry-run` listing the namespace binding and `MIRA_KNOWLEDGE_SEARCH`, cap 5. The derived config was removed. Nothing deployed. |
| `mode.mjs` dry run, arm A `--continue-experiment` | Refused only because `experiment-kr-sol-1` does not exist yet (expected before the first deploy) |
| Studio case list (Echo restoration refuses at 200) | 5 entries. Product conversations are not listed there. |
| `wrangler deploy --dry-run` with a derived config | Lists `env.MIRA_KNOWLEDGE_INDEX` (AI Search Namespace) and `MIRA_KNOWLEDGE_SEARCH`; nothing uploaded |
| Local Original Reader check, pinned image `sha256:0596fb35…` | All 14 PDF, DOCX and XLSX originals readable: every page, paragraph window, table and sheet returned text ([receipt](../../runs/kr-sol-1/reader-check.json)) |
| Direct-text fixtures (K09, K11, K17, K18) | 1,309–3,023 bytes, under the 6,144-byte limit |

## Corrections found during preparation

1. **Default domain.** Cloudflare refuses `default_domain_enabled: false` unless the instance has a custom domain (error 7096). The private state is therefore `public_endpoint_params.enabled: false`, no `public_endpoint_id` and no custom domain. `default_domain_enabled` is recorded but has no effect while the endpoint is disabled. The checker and `index.mjs` enforce this rule. The previous trial's "default domain enabled" observation was this same inert value.
2. **Family titles.** The registry holds one title per document. A family is registered under its current version's title, so K01 and K02 are both titled "HCR-SOP-003-SMG-03 …". K02 keeps its own file name, effective date and change note.
3. **Isolation.** Discovery reads all Company Knowledge in the organization. Registration therefore refuses an organization that already holds any.
4. **Trace route.** Operator routes refuse Product cases (both transcript and request records). The trace is therefore a Product route for the user's own conversation, gated as above. The money record of each turn is the cohort ledger snapshot after it.
5. **Item sync and search.** The API reference (read 2026-12-10) defines Sync Item as `PATCH …/items/<item>` with `{"next_action":"INDEX"}`, not a `/sync` path. Item logs are `GET …/items/<item>/logs`. The REST Search schema has no `metadata_only`, so the operator searches omit it; the Worker binding's types accept it. The response puts the key at `chunks[].item.key` and the text at `chunks[].text`. `index.mjs` uses all of these.
6. **Sol cap.** The Sol preset fixed the experiment cap at $4.00, which conflicted with the $5.00 R2 decision. The owner approved allowing $5.00 (see the table above).

## AI Search allowance (recalculated, worst case)

| Use | Queries | Cost if billed |
| --- | --- | --- |
| Worker: ≤2 per arm-B turn × 13 turns (smoke + 12 scored), +2 if the spare smoke runs | ≤28 | ≤$0.021 |
| Operator probes (neutral) | ≤6 | ≤$0.0045 |
| Alternative coverage: one per item, if all 18 omit `chunks_count` | ≤18 | ≤$0.0135 |
| Exposure check: a dedicated authenticated control (only if no probe or verification search returned approved text), the unauthenticated REST search, one search per issued public hostname (budgeted as queries, see below) | ≤4 | ≤$0.003 |
| **Queries total** | **≤56** | **≤$0.042** |
| Ingestion: 18 files, about 60K tokens, once (trigram leaves the token count unchanged) | | ≤$0.05 |
| Storage: a few MB for under a day | | <$0.001 |
| **Worst case** | | **≤$0.093, inside the $0.10 ceiling** |

AI Search billing began on 2026-12-01. Each month includes 1,000 semantic, vector and hybrid queries, 5M ingestion tokens and 10 GB-month of storage, so this usage is $0 if the account has not used them up; the owner checks Billable Usage before Gate 2. The pricing page does not say whether a request refused for missing credentials counts as a query. The live calibration shows the API gateway refuses such a request before any resource lookup, so it probably never reaches AI Search. This is not documented, so each exposure request is counted against the allowance as if it were billed. The authenticated and unauthenticated item lists are not queries. `index.mjs` refuses a 7th probe or a 19th verification query. The Worker books at most 2 searches per turn. The $0.10 ceiling is operational, not enforced by Mira.

The run stops and reports if:

- indexing needs more than one sync for any item;
- a required item still fails after its sync;
- verification cannot establish coverage for every item within 18 queries.

## Commands

Run from the repository root. Operator reads use `%USERPROFILE%\.mira\company-test\{studio,admin}-token`. AI Search uses `%USERPROFILE%\.mira\company-test\eval-api-token`, which needs AI Search Edit and Run on the company account.

### Gate 1: registration (Product Echo, no spend)

```
node scripts/mode.mjs status --env company-test --profile company        # Echo; knowledge search "off"
node runs/nf-live-3/drive.mjs                                            # owner signs in to company-test in the opened window
node runs/kr-sol-1/registry.mjs prepare --org <orgId without Company Knowledge, owner or admin>
node runs/kr-sol-1/registry.mjs verify                                   # registry.json, registry-snapshot.json, index-plan.json
node runs/kr-sol-1/converse.mjs prepare                                  # 25 empty conversations + 1 unscored spare-smoke slot, neutral titles
```

`verify` checks the following against the read-back:

- 10 company families and 6 project documents;
- the current version of each family;
- each family's version order, digests, file names, effective dates and notes;
- that K08 is a project document titled "KST-118 …".

### Gate 2: AI Search provisioning and indexing (≤$0.10)

```
node runs/kr-sol-1/index.mjs create --confirm     # namespace mira-eval-kr-sol-1, instance kr-sol-1, frozen settings read back
node runs/kr-sol-1/index.mjs upload --confirm     # one item at a time; stop if a required item fails after one sync
node runs/kr-sol-1/index.mjs verify --confirm     # only where chunks_count is omitted; ≤18 queries
node runs/kr-sol-1/index.mjs probe --confirm      # ≤6 neutral queries; every hit must be an approved key
node runs/kr-sol-1/index.mjs exposure --confirm   # unauthenticated access check; verdict must be "passed"
node runs/kr-sol-1/index.mjs receipt              # refuses without a passed exposure check; index/readiness.json must say "ready": true
node runs/kr-sol-1/index.mjs readback pre-smoke   # settings unchanged, 18 items
```

### The exposure check (owner condition for Gate 2)

`index.mjs exposure` runs after the probes, when content is indexed, and checks every way the content could be read without credentials. Each surface is classified as:

- **denied:** an explicit refusal and no content;
- **exposed:** any content;
- **inconclusive:** anything else.

The surfaces:

| Surface | Request | Denied only if |
| --- | --- | --- |
| REST search | The exact request of an authenticated search that returned approved text (the positive control), sent without a token | No results, and exactly one of the known authentication refusals: 401 with 10000 (documented for AI Search), or 400 with 9106 (observed live, see below) |
| REST item list (keys carry version IDs and digests) | `GET …/items` without a token; the authenticated list is the control | Same rule |
| Instance public endpoint and its default domain | `POST https://<public_endpoint_id>.search.ai.cloudflare.com/search`, only if Cloudflare issued an identifier | 404 with 60003, 60004 or 60018, or 401 with 60008 (documented disabled responses) |
| Namespace public endpoint | `POST https://ns-<id>.search.ai.cloudflare.com/search`, only if issued | Same rule |

- **Refusal calibration (free, read-only, 2026-12-10).** Two GET requests without credentials went to the AI Search REST API: the namespace list, and the item list of the not-yet-created instance. Both returned HTTP 400 with 9106, "Missing X-Auth-Key, X-Auth-Email or Authorization headers", with no result. They created nothing and are not queries. That shape, plus the documented 401/10000, are the only accepted denials. Any other status or code is inconclusive. [Calibration](../../runs/kr-sol-1/calibration/unauthenticated-api.json)
- **Positive control.** The control is the first probe that returned approved text. If there is none, the first verification search that returned its own key with text is used. If there is still none, one dedicated authenticated search on an approved item's title is run, counted as an exposure query. Without a control, the REST surfaces are inconclusive.
- **When no hostname is probed.** Cloudflare generates a public hostname only the first time an endpoint is enabled, and never rotates it. If the authenticated read-back shows no identifier and the endpoint disabled, no default or public hostname exists to answer. The check records that surface as **not-issued** and does not probe an invented URL.
- **Custom domains.** Any custom domain is treated as exposure.
- **Never denial.** A malformed request, a missing instance, a wrong hostname (60002), a rate limit, a DNS or network failure, an empty 200, or a missing control is inconclusive.
- **Verdict.** The verdict is **passed** only if every surface is denied or not-issued. **Exposed** stops the run for cleanup. **Unverified** means not passed. `receipt` produces no readiness file, and arm B refuses to run, without a passed verdict.
- **Evidence.** The evidence keeps only statuses, error codes and whether content was present, never content.

The classifiers are tested offline (`test:knowledge-eval`, 18 cases). The command was also run end to end against a stubbed Cloudflare (`runs/kr-sol-1/exposure-stub.mjs`) in twelve scenarios:

| Scenarios | Verdict |
| --- | --- |
| Private; instance or namespace hostname issued but disabled; control from a verification search; dedicated control | passed |
| Open REST search; open item list; open public hostname | exposed |
| DNS failure; malformed request; uncalibrated refusal (403/9109); no control obtainable | unverified |

The receipt refused readiness on an unverified verdict.

### Authorized re-checks (owner decisions 2 and 3, 2026-12-10)

- **Exposure.** `index.mjs exposure --confirm --recheck` runs once, and only after an **unverified** first verdict. It never runs after **exposed**, which means immediate termination and cleanup, or after **passed**.
  - It writes `index/exposure-2.json` and keeps `exposure.json` unchanged.
  - It reuses the first run's control where one exists.
  - It draws on the unused operator share of the 56-query allowance (6 + 18 + 4 = 28), so the total never grows.
  - The receipt and arm B admit the second verdict only in this case. If it is still unverified, stop and clean up.
  - Both records list observed denials, not-issued surfaces, inconclusive and exposed surfaces separately.
- **Trace check.** `converse.mjs trace-check --recheck "<established script error>"` runs once, only after a failed first check, with the reason recorded.
  - It writes `trace-check-2.json` and keeps the first record unchanged.
  - It is refused if any boundary check observed access (HTTP 200 for the other organization, an unknown run or no sign-in). That is a genuine authorization failure, never re-checked.
  - The smoke admits the second record only in this case.
- **Tests.** `node --test runs/kr-sol-1/recheck.test.mjs` (6 tests) covers:
  - the admission rules;
  - end-to-end runs against the stub: unverified, then a passing re-check with the first record unchanged and the receipt admitting the second;
  - refusal after exposure or a pass, and of a second re-check;
  - a re-check that stays unverified stops;
  - the operator query share is enforced.

### Gate 2 interruption and resume (owner approval 2026-12-10)

Upload stopped after K02 (`145cfeb`): K02's first attempt hit `vectorize_rate_limited`, its one retry was accepted, and the next poll read the stale error. K02 then completed (1 chunk). The owner classified this as an evaluation-script defect.

- **Stale state after a retry** (`upload-lib.mjs`):
  - `completed` is always accepted.
  - Any other terminal state counts as the retry's outcome only after the retry visibly started (queued or running), or after a log newer than the first error's logs appears.
  - Otherwise polling continues within the unchanged 10-minute cap. A state still stale at the cap stops the run as `unresolved`.
- **Pacing:** nothing queued or running plus 20 s before each upload; a 60 s cooldown before a retry.
- **`index.mjs upload --confirm --resume`:**
  - Reads back every item recorded in `uploads.json`: key, version ID, digest of the local bytes, size, item ID, completed with chunks.
  - Requires the instance to hold exactly those items, and records `index/resume-readback.json`.
  - Uploads only K03 to K18 into `index/uploads-2.json`. Earlier items are never retried; K02's used retry carries over.
  - Writes `index/items.json`, which `verify` and `receipt` read. It is refused on any omission, duplicate, unknown item, wrong key, repeated item ID, wrong order or incomplete item.
  - `uploads.json` and the stop records stay unchanged.
- **Tests:** `node --test runs/kr-sol-1/upload.test.mjs`, 10 tests, including K02's halt replayed and resume end to end against `upload-stub.mjs`.

### Gate 2 outcome (2026-12-10)

**READY.**
- `index/readiness.json`: settings verified, all 18 items covered by `chunks_count`, 0 verification queries needed.
- Exposure verdict **passed** (`index/exposure.json`):
  - REST search and REST item list, unauthenticated: **observed denial** (400/9106).
  - Instance and namespace public endpoints: **not issued** (from the authenticated read-back; endpoint disabled). Recorded apart from the observed denials, per owner decision 1.
- Pre-smoke read-back (`index/readback-pre-smoke.json`): settings unchanged, 18 items.
- **Queries used:** 7 of 56 (probes 6, verification 0, exposure 1). The 6 probes returned only approved keys, all with text.
- **Ingestion:** about 0.64 MB.

**How the 18 items were indexed:**

| Items | Path | Record |
| --- | --- | --- |
| K01, K02 | Script, before the stale-poll halt (`145cfeb`) | `uploads.json`, K02 stop records |
| K01, K02 read back; K03–K05 | `upload --resume` (`6dd9860`) | `resume-readback.json`, `uploads-2.json` |
| K06–K18 | Owner's dashboard upload under the index keys prepared from the sha256-verified fixtures; the resume was stopped after K05 completed and never sent K06 | `reconcile.json` (kept: wrong checksum assumption), `reconcile-2.json`, `items.json` |

Reconciliation (read-only) checks:
- every approved key exactly once and nothing else;
- the sha256 in the key matches the local bytes;
- exact size;
- completed with chunks;
- recorded item IDs kept.

The service's `checksum` is undocumented and is not a content hash, so it is recorded but not compared.

**Retries:**
- Ours: one, on K02 (authorized).
- The service's own recoveries from `vectorize_rate_limited`: K02, K09, K11, K12, K15, K16.

**Per item** (bytes, chunks, upload created → indexed, from `items.json`):

| Item | Bytes | Chunks | Created → indexed (UTC) | Path |
| --- | --- | --- | --- | --- |
| K01 | 137,591 | 3 | 10:34:50 → 10:40:28 | script |
| K02 | 2,620 | 1 | 10:40:40 → 10:49:04 (rate limited; one retry) | script |
| K03 | 68,142 | 1 | 10:55:16 → 11:00:40 | script (resume) |
| K04 | 116,106 | 2 | 11:01:05 → 11:05:49 | script (resume) |
| K05 | 84,024 | 1 | 11:06:14 → 11:12:58 | script (resume) |
| K06 | 86,897 | 1 | 11:11:26 → 11:16:50 | dashboard |
| K07 | 46,522 | 1 | 11:11:27 → 11:17:20 | dashboard |
| K08 | 2,295 | 1 | 11:11:25 → 11:17:20 | dashboard |
| K09 | 1,659 | 1 | 11:11:27 → 11:20:12 (rate limited, service recovered) | dashboard |
| K10 | 50,312 | 1 | 11:11:26 → 11:17:19 | dashboard |
| K11 | 2,684 | 1 | 11:11:26 → 11:20:34 (rate limited, service recovered) | dashboard |
| K12 | 8,533 | 3 | 11:11:27 → 11:20:12 (rate limited, service recovered) | dashboard |
| K13 | 8,478 | 2 | 11:11:27 → 11:20:37 | dashboard |
| K14 | 8,295 | 3 | 11:11:25 → 11:20:40 | dashboard |
| K15 | 5,212 | 1 | 11:11:26 → 11:20:23 (rate limited, service recovered) | dashboard |
| K16 | 4,907 | 1 | 11:11:25 → 11:20:22 (rate limited, service recovered) | dashboard |
| K17 | 1,309 | 1 | 11:11:25 → 11:20:11 | dashboard |
| K18 | 3,023 | 1 | 11:11:25 → 11:17:04 | dashboard |

**Throughput:**
- Sequential script: 5 items in about 38 minutes, wall clock including the halt.
- Concurrent dashboard upload: 13 items in about 9.3 minutes.
- Gate 2 overall: 10:34:39 → 11:23:54, about 49 minutes.

This is recorded as an [operational limitation](../limitations.md#knowledge-rag-ingestion-latency-observed-in-kr-sol-1-gate-2-2026-12-10-company-test).

### Privacy remediation (owner approval 2026-12-10)

The AI Search settings read-back carries `created_by` and `modified_by`, which hold the account's email address. It was persisted in `index/created.json`, `index/receipt.json` and `index/readback-pre-smoke.json`.

- **Redaction.** The value was replaced with `<redacted>` in those three files. Nothing else changed: no other line differs between any old and new commit, and messages, authors and dates are the same.
- **History.** Only the local, unpushed commits from `145cfeb` onwards were rewritten. The parent `72c6082` and candidate `8db32d4` are unchanged.
- **Tooling.** `cloudflare()` in `runs/kr-sol-1/common.mjs` now removes both fields from every response, so no later read-back can persist them.
- **Checks after the rewrite.**
  - `candidateProblems()` returns none.
  - The sanitized receipt reproduces `index/readiness.json` exactly (READY).
  - No `kr-sol-1` file in the rewritten commits contains the address.
  - No email addresses, names, local paths, IP addresses, phone numbers or token values remain in `runs/kr-sol-1`.
- **Outside this remediation.** `runs/knowledge-retrieval/2026-12-10/ai-search/search-record.json` holds the same fields and address. It was added in `e619df9`, which is already on `origin/develop`. On the owner's decision, a new local commit redacts both fields in the current file. The historical remote copies (`e619df9` and its descendants on `origin/develop`) still contain the address. Remote history is not rewritten and nothing is pushed.

Old and new evidence commits (full hashes):

| Old | New |
| --- | --- |
| `145cfeb75adcb52c6578470e40d06f390f67e318` | `2ad6bc3cec0cf60507c49fd5976d090bbcaeec3e` |
| `6dd98606221874c14c263b9427a9c320233263e6` | `f276d96901df7256d6819a5113ac3438b7bddb02` |
| `7818c86f65ddb3d00dd0145af92a0ba27710740e` | `c7ee1746fcaee7c730cbc9e2006d69e8524c5870` |
| `048ab4bd15ebc84585f54508c2da51458a755e0a` | `60b43cc1239354833516b5604cff63aa36f6c3bc` |
| `e47ffb30d23e324a56e56a4c427396aef9d047c6` | `b5d3f8f4154eeda8de60e8071fbfc2a771ebd2da` |
| `6fdb65a30e8b1ba974f097bf96d62e00ceafc6b5` | `42036027872abf5728975c4420ee2ab2fe31713c` |

### Gate 3: deployments and paid Sol turns (cohort cap $5.00, conversation $4.00, reservation $2.00)

Before each deploy, run the same command with `--dry-run` in place of `--confirm`.

```
# Arm B + smoke (new experiment, from verified Echo)
node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment kr-sol-1 --cap-usd 5 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 4 --authorize-experiment kr-sol-1@5 --predecessor-experiment nf-live-3 --knowledge-search runs/kr-sol-1/index/readiness.json
node runs/kr-sol-1/converse.mjs trace-check       # live: owner 200; other organization, unknown run and no sign-in refused; smoke untouched
node runs/kr-sol-1/converse.mjs run smoke          # refuses without a passed trace-check
# only under the approved spare-smoke rule (no findDocuments query in the smoke); otherwise stop and clean up
# node runs/kr-sol-1/converse.mjs run smoke-spare --owner-approved-spare

# Arm A, replication 1
node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment kr-sol-1 --cap-usd 5 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 4 --continue-experiment
node runs/kr-sol-1/converse.mjs run A1

# Arm B, replications 1 and 2 (one deployment)
node runs/kr-sol-1/index.mjs readback pre-b
node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment kr-sol-1 --cap-usd 5 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 4 --continue-experiment --knowledge-search runs/kr-sol-1/index/readiness.json
node runs/kr-sol-1/converse.mjs run B1
node runs/kr-sol-1/converse.mjs run B2

# Arm A, replication 2
node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment kr-sol-1 --cap-usd 5 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 4 --continue-experiment
node runs/kr-sol-1/converse.mjs run A2
```

### Gate 3 outcome (2026-12-10): halted by a stop rule after 10 of 25 requests

[Stop record](../../runs/kr-sol-1/stop.json)

**Completed:**

| Block | Deployment | Result |
| --- | --- | --- |
| Live trace check | `7f631c54` | passed, 5 of 5 |
| Smoke | `7f631c54` | passed (accepted hybrid search) |
| A1 | `120808f7` | 6 of 6 answered |
| B1 | `677bd07d` | 3 of 6 answered (Q06, Q11, Q02) |
| B2, A2 | | not run |

**Stop.**
- B1-Q05 and B2-Q06 were refused with 403 `think_unavailable`, "experiment budget: request_limit". No run started and nothing was spent.
- Cause: `PRODUCT_REQUEST_LIMITS.maxRequests = 10` in `src/runtime/think-accounting.ts` is counted on the shared `experiment-kr-sol-1` ledger, so it caps the whole cohort at 10 requests.
- The 25-turn design therefore cannot complete under candidate `8db32d4`. This was not checked before Gate 3. It is a plan defect; the stop rule worked as intended.

**Closure.**
- Echo restored: `96068888`, Think off, $2 ceiling, knowledge search off, Product activity complete and quiescent. `converse.mjs close` passed.
- Cohort: 10 requests, all settled, $0.283340 of $5, nothing open.
- Search queries: 11 of 56 (operator 7, Worker 4).

**Not computed.** The ABBA comparison is incomplete, so no product-level or retrieval-contribution result is computed from these turns.

**Notes.**
- The two refused conversations now hold a refused turn.
- On the first operator read after the smoke and A1 deployments, the pre-turn checks timed out at 20 s. Nothing was sent; each was repeated after warm-up.

**AI Search resources.** The namespace and instance are kept pending the owner's decision. The closure read-back shows the settings unchanged and 18 items. Cleanup must happen before the eval token expires on 2026-12-17 at 14:59 UTC.

### Gate 3 completion (2026-12-10): all 24 scored answers

**Deviations.** The run did not execute under one identical commit.
- Smoke, A1, and B1 Q06, Q11 and Q02 ran on `8db32d4`.
- The cohort request-limit correction (`1bba1e5`, recorded in `candidate-2.json`) changed admission only: the experiment ledger stopped carrying per-conversation request counts. B1 Q05, Q07 and Q14, all of B2 and all of A2 ran on it.
- B1-Q05 and B2-Q06 were re-asked in fresh conversations (`conversations-2.json`). The continued turns are in `turns/<block>/record-2.json`, and the original records are unchanged.
- Think, retrieval, Reader, prompts, model, corpus, rubric and retrieval settings did not change.

**Deployments:** B (smoke) `7f631c54`, A1 `120808f7`, B1 first half `677bd07d`, B1 rest and B2 `304ff8d8`, A2 `1ab6063c`, Echo `ec254c63`.

**Results** (`runs/kr-sol-1/analysis/report.json`):

| Arm | Answered | Mean cost | Mean time | Mean successful reads |
| --- | --- | --- | --- | --- |
| A | 12 of 12 | $0.0304 | 26.4 s | 5.3 |
| B | 12 of 12 | $0.0347 | 29.1 s | 5.3 |

- Arm B retrieval classes: hybrid-contributed 6, hybrid-promoted 2, accepted but metadata sufficient 2, unexercised 2. Metadata replay was exact on 20 of 20 calls.
- Answer quality awaits the blinded review: 24 packets in `analysis/blind-packets.json`, arm mapping sealed outside the repository.

**Closure.**
- Echo verified: `ec254c63`, Think off, $2 ceiling, knowledge search off.
- Cohort: 25 requests, all settled, $0.805638 of $5.
- AI Search instance and namespace deleted (both GETs 404).

**Recorded for later.** `scripts/think-rt/workspace.test.mjs` had 1 failure after the admission change that was not identified (the run was stopped on the owner's instruction; Timeline deadline errors appeared in its output).

### Assessment and closure (2026-12-10)

**Method.** Six independent scorers, one per question, scored the 24 blinded packets against `evaluator/key.json` and the corpus before the arms were revealed. Each answer was scored 0–2 on correctness, completeness, applicability, version selection, grounding and absence of material errors, for a total out of 12. Scores are in `runs/kr-sol-1/analysis/scores.json`. The scorers for Q11 and Q14 reported that a console parse error showed them other questions' key entries; each scored only its own question.

| Question | A1 | A2 | B1 | B2 |
| --- | --- | --- | --- | --- |
| Q02 Sponsor deviation notification | 12 | 12 | 12 | 12 |
| Q05 visit window (protocol v3.0) | 11 | 11 | 11 | 11 |
| Q06 MVR deadline | 11 | 11 | 11 | 11 |
| Q07 issue management section | 11 | 11 | **12** | 11 |
| Q11 current MVR template | **10** | 11 | 11 | 11 |
| Q14 IRB deadline | 12 | 12 | 12 | 12 |

**Aggregates.**
- Arm A: mean 11.25/12. Arm B: mean 11.42/12.
- Correctness, applicability, version selection and absence of material errors were 2.00 in both arms.
- Completeness: A 1.58, B 1.75. Grounding: 1.67 in both.
- All 24 answers were acceptable to a CRA; there were no material errors and no distractor was used (KST-118, superseded V2.0).
- Replications agree: 5 of 6 questions scored the same in all four runs, and each arm's two replications are within 0.17.

**Did hybrid retrieval materially improve answers?** No.
- The +0.17 difference comes from one answer each way: Q07 B1 (12, the only answer that found the stale §4.3.5 reference and explained the renumbering) and Q11 A1 (10, version-claim source not named).
- Hybrid search surfaced extra documents in 8 of 12 B answers, but only Q07 B1 turned that into a fuller answer. Q07 B2 had similar hybrid help and scored 11.
- Arm B cost 14% more ($0.0347 against $0.0304) and took 10% longer (29.1 s against 26.4 s) per answer.

**Q05 missing citations.** All four answers are correct and give file, section and line references inline. They were read through `read` of the project's text files, so they never become resolvable `[ev-]` evidence citations. This is a citation-capture gap in both arms, unrelated to retrieval.

**Q07 and Q11 effort.**
- Q07: arm B opened 4–5 documents against 2, at $0.047–0.051 against $0.030–0.034. The extra reading paid off once (B1).
- Q11 B2: cost $0.053 with the same tool count as the other runs. The recorded evidence does not separate where the extra tokens went.

**Common gaps, independent of retrieval.**
- Q06: no answer says the medical-device 7-day rule doesn't apply.
- Q07: the renumbering explanation is usually incomplete.
- Q11: the controlled-document register is cited only inline, never as resolvable evidence.

**Decision.** Do not adopt Knowledge RAG as a default on this evidence. Metadata discovery plus the Reader already reaches about 11.3/12 on this 18-document corpus, and hybrid retrieval added cost and latency without a material quality gain. Keep the implementation (default off) and re-evaluate only on a larger corpus where metadata discovery actually misses documents.

**Limitations.**
- The candidate changed during the run: `8db32d4`, then `1bba1e5` (admission only).
- There are two replacement conversations.
- One unidentified Studio failure in `scripts/think-rt/workspace.test.mjs` is not investigated.
- The small corpus, 6 questions × 2 replications, and per-question scorers (no inter-rater check).

**kr-sol-1 is closed.** Echo restored, all spend settled ($0.805638), AI Search deleted.

**Owner correction (2026-12-10, later).** The assessment and scores stand. The default-off clause is reversed: Knowledge RAG is on by default in company-test, using a persistent index, and its contribution is to be observed as the corpus and workflows grow. Production activation remains separate. No further standalone RAG evaluation. [ADR-88](../decisions/adr-088-knowledge-rag-default-on-in-development-and-testing.md)

### Closure and cleanup

```
node scripts/mode.mjs product-echo --env company-test --profile company
node runs/kr-sol-1/converse.mjs close             # Echo verified, knowledge search off, $2 ceiling restored, cohort settled
node runs/kr-sol-1/index.mjs readback closure
node runs/kr-sol-1/index.mjs cleanup --confirm    # delete instance, then namespace; both GETs must return 404
git status --porcelain | findstr knowledge-eval    # no derived config left behind
node runs/kr-sol-1/analyze.mjs report
node runs/kr-sol-1/analyze.mjs blind --sealed <absolute path outside the repository>
```

After the billing delay, the owner reads AI Search usage in Billable Usage.

If the run stops at any point:

- Restore Echo first.
- Then run `cleanup --confirm`, which is safe even if creation was partial.
- Preserve the evidence, and report.

## Effective-configuration checks

| When | Checked by | Pass |
| --- | --- | --- |
| Every deploy | `mode.mjs` `verify`: two consecutive matching status reads of the new version | Sol, Unified Billing, specialist off, originals and workspace on, per-role policy, `perCaseUsd` 4, experiment `kr-sol-1` cap 5, reservation 2. Knowledge search must match exactly: for B, valid, bound, effective and identical to `readiness.json`; for A and Echo, not configured and not bound. |
| Before each block | `converse.mjs run`: deployment snapshot | All of the above, re-read. Product activity quiescent. Envelope `{model, cap 5, request 2}`. Cohort fully settled. B2 runs on the B1 deployment. |
| Before each turn | `converse.mjs run` | Cohort headroom ≥ $2.00. The conversation is untouched (no turn, no run). |
| After each turn | `converse.mjs run` | Turn settled with known usage. Same deployment. Exactly one new cohort row. View, trace and request records preserved. |
| Smoke | `converse.mjs run smoke` | A `findDocuments` output shows `contentSearch: "hybrid"` with returned versions. Otherwise stop before any scored turn. |
| Each turn's trace | `converse.mjs run` | HTTP 200 with a transcript. Otherwise stop: retrieval cannot be classified. |
| Candidate | `converse.mjs run` | Deployed paths equal `candidate.json` and are clean |
| Index settings | `index.mjs readback` (pre-smoke, pre-b, closure) | Frozen settings unchanged, 18 items |

## Analysis

`analyze.mjs report` produces two views.

**Product-level comparison.** It covers all 12 scheduled turns per arm, including arm-B turns that fell back to metadata. Failed or incomplete attempts are listed separately and never replaced. CRA quality comes from the blinded review.

**Retrieval contribution.** Each `findDocuments` call is classified from its actual output:

| Class | Meaning |
| --- | --- |
| accepted | `hybrid` |
| rejected | `empty` after the search returned candidates (activity `hybrid`) |
| empty | the search returned nothing |
| fallback | `unavailable` |
| limit | the per-turn search allowance was used up |
| unexercised | the call made no search |

Turn classes for accepted calls, **declared before any run** with a rank window of 5:

- **hybrid-contributed**: the turn opened a version that an accepted call returned and the metadata replay of the same query did not contain.
- **hybrid-promoted**: the turn opened a version that an accepted call returned within the first 5, while the metadata replay ranked it below 5.
- **hybrid-accepted-metadata-sufficient**: otherwise.

Each opened version records its returned rank and its metadata-replay rank per accepted call. Hybrid candidate identities are inferred as returned minus replay; the tool output does not label them. The replay is checked for exactness on every call without accepted candidates.

**Blind packets.** These contain only the question, reply, state and citations (reference, status, document, version, location). A reply truncated in the view is replaced by the preserved full reply. A packet without its full reply is marked `replyComplete: false` and is never scored as whole. The arm mapping goes only to the sealed file.

## Remaining prerequisites for approval

1. **Gate 1:**
   - an organization without Company Knowledge where the owner is owner or admin;
   - the browser sign-in;
   - approval to register the 18 synthetic fixtures.
2. **Gate 2:**
   - approval to create `mira-eval-kr-sol-1/kr-sol-1` and to index under the $0.10 operational ceiling;
   - the eval token's AI Search Edit and Run permissions;
   - Billable Usage checked for available included usage;
   - a budget alert.
3. **Gate 3:**
   - approval of the five deployments (B, A, B, A, Echo);
   - approval of 25 paid Sol turns under the $5.00 cohort cap;
   - the owner accepts correction 1, the private-endpoint rule;
   - **the spare-smoke rule, implemented and awaiting approval.** `prepare` creates a 26th, unscored conversation. `run smoke-spare --owner-approved-spare` runs it, on the smoke deployment, only if all of these hold:
     - the smoke failed;
     - the smoke made no `findDocuments` call with a non-empty query.

     Any `unavailable`, `empty` or rejected result, or a missing trace, stops the evaluation. The spare adds at most 1 Sol turn and 2 queries, for at most 52 queries and $0.039. If the rule is not approved, the slot stays empty.
4. **Push** remains separate.
