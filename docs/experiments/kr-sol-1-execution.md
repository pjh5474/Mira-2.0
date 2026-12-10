# kr-sol-1: execution runbook

**Status (2026-12-10): prepared, not executed.** Nothing has been provisioned, registered remotely, indexed, deployed or paid for, and nothing is pushed. Every step below waits for the owner approval named at its gate. Owner decisions: R2 with A → B → B → A, trigram tokenizer, keyword match mode `and`, 0.4 threshold, reranking and cache off, public endpoints disabled, K08 kept as a distractor, narrow alternative coverage. [Readiness report](kr-sol-1-readiness.md) · [Paired procedure](../../evals/knowledge-retrieval/paired-sol.md)

## Implementation candidate

Both arms deploy the same recorded commit, the local `develop` HEAD that contains this runbook. It adds:

| Change | Where | Effect |
| --- | --- | --- |
| Effective knowledge-search status | `src/product/knowledge-search.ts`, `src/studio/api.ts` (`thinkKnowledgeSearch`) | Reports the selection identities and whether the gate and binding make search effective. Shows no content. |
| Evaluation trace | `src/agents/project-agent.ts` (`transcript`), `src/index.ts` (`GET /api/admin/think/<case>/transcript`) | Operator-only, and served only where `MIRA_ENV` is company-test with the `TEST` indicator. Returns tool inputs (queries) and each `findDocuments` result as `contentSearch` plus returned version IDs. |
| Deployment option | `scripts/mode.mjs`, `scripts/lib/mode-vars.mjs` | `product-think --knowledge-search <readiness.json>`, on company-test only. Accepts only a ready report for the same experiment. Writes a derived one-deploy config that holds the binding and the variable, then deletes it. Every deploy verifies the effective selection: exact for arm B, off for arm A and for Echo. |
| Coverage checker | `scripts/knowledge-rag-readiness.mjs` | Adds the frozen settings, the namespace and the private-endpoint rule. Alternative coverage applies only when the service omits `chunks_count`: the item needs a verification search that returns its own key with text. A missing count alone is never enough. A count of 0 is never accepted. |
| Harness | `runs/kr-sol-1/` | `plan.json` (frozen), plus registration, index lifecycle, runner, local Reader check, analysis and blind packets |
| Tests | `scripts/test-knowledge-eval.mjs` (`npm run test:knowledge-eval`) | 15 offline cases |

Checked-in `wrangler.jsonc` still has neither the binding nor the variable. Without `--knowledge-search`, every deploy verifies that search is off.

**Offline verification (2026-12-10).**

| Check | Result |
| --- | --- |
| Typecheck | clean |
| `test:knowledge-eval` | 15/15 |
| `test:product` | 69/69 |
| `test:think-safety` | 18/18 |
| `test:unit` | 52/52 |
| Product workerd suites (discovery, evidence, native context, specialist, staging) | 42/42 |
| `wrangler deploy --dry-run` with a derived config | Lists `env.MIRA_KNOWLEDGE_INDEX` (AI Search Namespace) and `MIRA_KNOWLEDGE_SEARCH`; nothing uploaded |
| Local Original Reader check, pinned image `sha256:0596fb35…` | All 14 PDF, DOCX and XLSX originals readable: every page, paragraph window, table and sheet returned text ([receipt](../../runs/kr-sol-1/reader-check.json)) |
| Direct-text fixtures (K09, K11, K17, K18) | 1,309–3,023 bytes, under the 6,144-byte limit |

## Corrections found during preparation

1. **Default domain.** Cloudflare refuses `default_domain_enabled: false` unless the instance has a custom domain (error 7096). The private state is therefore `public_endpoint_params.enabled: false`, no `public_endpoint_id` and no custom domain. `default_domain_enabled` is recorded but has no effect while the endpoint is disabled. The checker and `index.mjs` enforce this rule. The previous trial's "default domain enabled" observation was this same inert value.
2. **Family titles.** The registry holds one title per document. A family is registered under its current version's title, so K01 and K02 are both titled "HCR-SOP-003-SMG-03 …". K02 keeps its own file name, effective date and change note.
3. **Isolation.** Discovery reads all Company Knowledge in the organization. Registration therefore refuses an organization that already holds any.
4. **Trace route.** Product conversations are not reachable through the Studio transcript route. The company-test-only admin route above preserves the queries and the `findDocuments` outputs.

## AI Search allowance (recalculated, worst case)

| Use | Queries | Cost if billed |
| --- | --- | --- |
| Worker: ≤2 per arm-B turn × 13 turns (smoke + 12 scored) | ≤26 | ≤$0.0195 |
| Operator probes (neutral) | ≤6 | ≤$0.0045 |
| Alternative coverage: one per item, if all 18 omit `chunks_count` | ≤18 | ≤$0.0135 |
| **Queries total** | **≤50** | **≤$0.0375** |
| Ingestion: 18 files, about 60K tokens, once (trigram leaves the token count unchanged) | | ≤$0.05 |
| Storage: a few MB for under a day | | <$0.001 |
| **Worst case** | | **≤$0.089, inside the $0.10 ceiling** |

All of this is $0 while it stays within the monthly included usage (1,000 hybrid queries and 5M ingestion tokens). `index.mjs` refuses a 7th probe or a 19th verification query. The Worker books at most 2 searches per turn. The $0.10 ceiling is operational, not enforced by Mira.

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
node runs/kr-sol-1/converse.mjs prepare                                  # 25 empty conversations, neutral titles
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
node runs/kr-sol-1/index.mjs receipt              # index/readiness.json must say "ready": true
node runs/kr-sol-1/index.mjs readback pre-smoke   # settings unchanged, 18 items
```

### Gate 3: deployments and paid Sol turns (cohort cap $5.00, conversation $4.00, reservation $2.00)

Before each deploy, run the same command with `--dry-run` in place of `--confirm`.

```
# Arm B + smoke (new experiment, from verified Echo)
node scripts/mode.mjs product-think --env company-test --profile company --confirm --experiment kr-sol-1 --cap-usd 5 --model openai/gpt-6.2-sol --unified-billing --writer-case-usd 4 --authorize-experiment kr-sol-1@5 --predecessor-experiment nf-live-3 --knowledge-search runs/kr-sol-1/index/readiness.json
node runs/kr-sol-1/converse.mjs run smoke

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

A turn is **hybrid-contributed** only when it opened a version that the accepted hybrid candidates surfaced and the metadata replay of the same query did not. The replay is checked for exactness on every call without accepted candidates.

**Blind packets.** These contain only the question, reply, state and citations (reference, status, document, version, location). The arm mapping goes only to the sealed file.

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
   - the owner accepts correction 1, the private-endpoint rule.
4. **Push** remains separate.
