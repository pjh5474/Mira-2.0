# kr-sol-1: Knowledge RAG paired Sol evaluation, execution readiness

**Date:** 2026-12-10. **Status: prepared and not run.** Owner decisions and the exact commands are in the [execution runbook](kr-sol-1-execution.md). This plan authorizes no resource creation, indexing, deployment, paid inference or push. It applies the [paired procedure](../../evals/knowledge-retrieval/paired-sol.md) without changing its questions or rubric. [ADR-87](../decisions/adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md) · [Integration plan](../research/knowledge-rag-integration-plan.md)

## 1. Configuration

| Item | Arm A (control) | Arm B (experimental) |
| --- | --- | --- |
| Environment | company-test, `TEST` indicator | same |
| Mode | `product-think`, Unified Billing, `openai/gpt-6.2-sol`, Writer and Judge Echo, specialist off, originals on | same |
| Discovery | metadata `findDocuments` | metadata plus hybrid AI Search: reranking, query rewrite and cache off; 2 attempts per turn; 2.5 s wait |
| `MIRA_KNOWLEDGE_SEARCH` / `MIRA_KNOWLEDGE_INDEX` | unset | emitted `workerConfig` / dedicated namespace binding |
| Experiment envelope | `kr-sol-1`: one fresh envelope shared by both arms | same |
| Conversation | one fresh conversation per question per arm, with one turn each | same |
| Sources, versions, role, Reader limits, prompts | identical registry, project and initial selection; no preselected answers | same |

**Topology.** Each arm uses six single-turn conversations, so sources opened for one question cannot carry over to the next. The arm switch is a deployment variable. Each arm therefore runs under its own deployment of the same commit. The second deployment uses `--continue-experiment`. Working memory and conversation search live in the `ProjectAgent` Durable Object, which is addressed by the conversation's case. The project is shared, but the conversations should be isolated from each other. Preflight P11 checks this.

## 2. Preflight

Each step needs read-back evidence. A successful write is not enough. The previous retrieval trial supplies four lessons:

- Attempt 1 stopped because the harness rejected HTTP 201 on namespace creation.
- K13, K15 and K16 reported `vectorize_rate_limited` after a successful upload.
- `default_domain_enabled` was `true` and `cache` was `true` by default, while the public endpoint was off.
- Every completed item had `chunks_count: null`.

The [AI Search trial record](../../runs/knowledge-retrieval/2026-12-10/ai-search/search-record.json) shows all four.

### Free local checks before any approval

| # | Check | Pass criterion |
| --- | --- | --- |
| L1 | Corpus digests | `node scripts/knowledge-rag-readiness.mjs <registry>` verifies 18/18 digests and assigns a disposition to every item |
| L2 | Coverage checker with the live receipt shape | **Done 2026-12-10:** a mock receipt with `chunks_count: null` on every completed item gives `ready: false`, exit 1. The same receipt with integer counts gives `ready: true`. The checker fails closed: the live receipt shape decides whether arm B can start (decision D5). |
| L3 | Original readability | The pinned company-test Reader image reads every PDF, DOCX and XLSX original locally, using the same launcher as `arm-a-docx-reader-check.json`. Every page, block or sheet window returns text below its clip. Record unreadable regions. |
| L4 | Direct-text size | K09, K11, K17 and K18 are 1,309–3,023 bytes, below the 6,144-byte `MAX_SOURCE_BYTES`. Pass. Their citations use file-and-line attribution, not ADR-85 `ev-` references (see §4). |
| L5 | Offline isolation tests | Re-run the 19 workerd discovery and evidence tests and the 69 product tests on the commit to deploy. They cover fabricated or stale hits, revoked users, cross-project hits, protected hits and digest mismatch. |

### Live checks after provisioning approval (no model spend)

| # | Check | Method and pass criterion |
| --- | --- | --- |
| P1 | Registry state and stale versions | Register through the Product APIs. Inside each family, register the older version first: K02 before K01, and K13 before K12. `discoverDocuments` treats `seq DESC` index 0 as current. Read the registry back. Each family's current and history state, effective date, applicability and retirement must match the manifest. Build the registry map from this read-back. Do not type it by hand. |
| P2 | Identity correspondence | For every item, the registry `sha256`, the manifest `sha256` and the digest in the index key are equal. A mismatch drops every hit without an error and shows as `empty`. |
| P3 | Private instance | Create the namespace and instance with all of these set explicitly: built-in storage, `source: null`, public endpoint off, `default_domain_enabled: false`, `cache: false`, OCR, summaries, rewrite and reranking off, hybrid index. Accept any 2xx response only after a GET read-back of the effective settings. Record the namespace, instance and account ID and check them against the company-test account. Also record `ai_gateway_id`, the tokenizer, `keyword_match_mode` and `score_threshold` (decision D2). |
| P4 | Index coverage | Upload each approved original once, using its generated key as the whole filename. Space the uploads out and poll each item to a terminal state. Upload one item at a time and wait for it to reach a terminal state before the next. Give an errored item at most one item-sync, and only after reading its log. If a required item (for example K13, needed for Q11) still fails, stop. Exclusions are allowed only if declared before upload. Do not re-upload: the key already exists and the API answers 409. Capture `chunks_count` with `items.get(id).info()` for each item. Take error detail from item logs and `stats().file_embed_errors`. Run `node scripts/knowledge-rag-readiness.mjs <registry.json> <index-receipt.json>`. The run proceeds only with `ready: true`. |
| P5 | Operator search check | Run at most six REST `search` calls with the adapter's options, using neutral queries that do not come from the paired questions. Each hit key must be in `indexedKeys`. Record the response shape and latency. This proves the instance works. It does not prove the Worker binding. |

### Deployment checks

| # | Check | Pass criterion |
| --- | --- | --- |
| P6 | Effective deployment | `mode:status` reports the deployed version, Sol, Unified Billing, specialist off, originals on, `budget.perCaseUsd === 4`, the `kr-sol-1` cap and the $2.00 reservation. No run is open or unreconciled. |
| P7 | Arm B configuration | Read back the deployed `MIRA_KNOWLEDGE_SEARCH` value byte for byte from the wrangler version, along with the `ai_search_namespaces` binding. JSON passed through `--var` with `shell: true` on Windows can be altered in transit. If parsing fails, if the org, project or experiment differ, or if the binding is missing, arm B silently becomes arm A. |
| P8 | Equivalence between arms | Diff the two deployments' effective status and variables. Only the two knowledge settings may differ. |
| P9 | Worker binding smoke (**paid Sol turn**) | Run one unscored turn in a separate conversation of the same project, with a neutral discovery request. The request asks Mira to find documents on a topic for which P5 returned hits on approved keys, so that `findDocuments` runs with a non-empty query. The smoke passes only if a call's **tool output** shows `contentSearch: "hybrid"`, meaning the registry accepted the candidates. The activity row does not prove this. It records the search state before registry acceptance, so a digest mismatch logs `hybrid` there while Think receives `empty`. A tool output of `empty`, `unavailable` or `limit`, or one without `contentSearch`, stops the run. No code path outside a Think turn reaches the binding. |
| P11 | Isolation and trace preservation | In every fresh conversation the view shows empty working memory and no earlier turns. A preserved turn record must keep each `findDocuments` call's input query, its `contentSearch` and its returned version IDs, because §4 depends on them. If it does not, D1 must add a harness capture or this check stops the run. |
| P10 | Before every turn | Cohort and conversation remaining are both at least $2.00. No unsettled row. Every B turn is classified from its activity rows (§4). |

### Synchronization and cleanup

While the evaluation runs, the corpus and registry stay frozen. Any change pauses arm B. A replacement version gets a new key. A withdrawn version is deleted and its removal verified. Then re-run P1, P2 and P4.

Close in this order:

1. Restore Product Echo without the binding or the variable. Verify Think and paid execution are off and the conversation ceiling is back to the default $2.00.
2. Delete the instance, then the namespace. Each GET must return 404.
3. Revert any `wrangler.jsonc` change and verify the checked-in configuration has no knowledge binding.
4. Preserve the ledger and activity snapshots.
5. After the billing delay, the owner reads AI Search Billable Usage.

## 3. Turns, cost and ceilings

Estimates come from the nf-live-3 continuation: $0.007–0.049 per Sol turn, $0.025 mean. These questions need discovery and several Reader selections, so the plan assumes **$0.03–0.07 per turn**.

| Option | Sol turns | Expected Sol | High estimate | Cohort cap | Conversation ceiling | Reservation |
| --- | --- | --- | --- | --- | --- | --- |
| R1: one pair per question | 12 scored + 1 smoke = **13** | ~$0.65 | ~$0.90 | **$4.00** | $4.00 | $2.00 fixed |
| R2: two pairs per question | 24 scored + 1 smoke = **25** | ~$1.25 | ~$1.75 | **$5.00** | $4.00 | $2.00 fixed |

- **Headroom.** Turns run one at a time. Each turn needs $2.00 free in both the cohort and its conversation. The cohort cap must cover settled spend before the last turn plus $2.00: at most $2.90 under R1 and $3.75 under R2. The $4.00 conversation ceiling was proven in nf-live-3, and a single-turn conversation uses about 1/30 of it. The plan does not depend on whether the ceiling check accepts remaining spend exactly equal to the reservation.
- **Stop rules.** Stop on budget refusal, an unfinished or unsettled turn, unknown usage, or P9 failure. There are no retries. An incomplete attempt is preserved, kept out of the scored pairs and reported.

AI Search is outside the Think ledger. Per-call cost is not observable and is recorded as unavailable.

| AI Search item | R1 | R2 | Cost if billed |
| --- | --- | --- | --- |
| Ingestion (18 files, ~60K tokens, once) | ~60K tokens | same | ≤$0.05; $0 within the 5M monthly allowance |
| Hybrid queries (≤2 per B turn plus ≤6 operator queries) | ≤20 | ≤32 | ≤$0.03; $0 within the 1,000 monthly allowance |
| Storage (a few MB for under a day) | ~0 | ~0 | <$0.01 |
| **Proposed AI Search ceiling** | | | **$0.10** |

Before provisioning, the owner confirms this month's AI Search included usage is largely unused and sets a budget alert.

## 4. Assessment rules

- **Blind scoring.** Score the replies in random order. Remove `contentSearch`, activity rows, timing and cost from the scoring packets. The owner or an independent CRA reviewer holds the rubric and criteria outside the workspace. Use the unchanged paired-sol rubric: material requirements, applicability, applicable version and claim support.
- **Reference integrity versus claim grounding.**
  - *Integrity* is mechanical: every `ev-` reference resolves to its registered version, digest and location.
  - *Grounding* is reviewed: the cited selection supports the claim with the right trigger, calendar, exception and owner.
  - Report the two separately. Direct-text sources (K09, K11, K17, K18) carry file-and-line attribution. Check them for grounding, but count them separately for integrity.
- **Classifying B turns.** Classify each `findDocuments` call from its tool output, then roll up per turn. A turn counts as hybrid when any call returned accepted hybrid candidates. Report `limit` calls as a count. Turn classes:
  - *Hybrid contributed:* a document that was opened and cited came from accepted hybrid candidates, and the metadata ranking did not return it. Check the metadata ranking by replaying the turn's own query words against the frozen registry snapshot, which is deterministic and free.
  - *Metadata already sufficient:* the decisive document was also in the metadata results.
  - *Empty:* search ran and no candidate was accepted.
  - *Fallback:* no call produced accepted candidates because of `unavailable`, a timeout or a missing `contentSearch`. These turns are reported as arm A–equivalent and are not counted as B results.
- **Retrieval effect versus model variability.** Credit an A/B difference to retrieval only when a hybrid contribution in the trace explains it. Report other differences as unexplained variance. Under R1, a single pair supports no reliability claim. R2 lets agreement within an arm be checked.
- **Process measures.** Record:
  - relevant sources found and opened;
  - versions consulted against the applicable version;
  - unnecessary, repeated and failed Reader selections, counted separately;
  - end-to-end latency and search latency;
  - settled Sol cost per turn;
  - AI Search usage, which is aggregate only.
  Use the recall diagnostic only to investigate misses.

## 5. Remaining owner decisions

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | **Deployment path for arm B.** `mode.mjs` cannot set `MIRA_KNOWLEDGE_SEARCH` or add the `ai_search_namespaces` binding, and status does not report either. Authorize a minimal, evaluation-only change: a company-test-only binding plus a preset option that passes the variable, reads it back and refuses on mismatch. The alternative is a documented manual wrangler procedure. Either is reverted at cleanup. The evaluation harness under `runs/kr-sol-1/` also needs authorization: registration, receipt capture, the single-turn runner, preservation and metadata replay. | Authorize the preset option and harness |
| D2 | **Index text settings.** The prior instance used the `porter` tokenizer, which Cloudflare documents as poor for Korean; Q06 and the SOPs are Korean. It also used keyword match mode `and` and a 0.4 score threshold. The adapter inherits the instance threshold. The 0.83 recall@5 diagnostic ran at threshold 0, so it does not describe the configuration under test. | `trigram`, mode `and`, threshold 0.4, all recorded. Do not tune after seeing results. |
| D3 | **Replication and ordering.** Choose R1 or R2 (§3). Also choose all-A-then-all-B, or ABBA blocks to reduce drift over time. ABBA is A Q1–3, B Q1–3, B Q4–6, A Q4–6 under R1, and A rep 1, B rep 1, B rep 2, A rep 2 under R2. It needs one extra deployment. Every deployment repeats P6–P8 and uses `--continue-experiment` after the first. | R2 with ABBA: about $1.25 of Sol, a $5.00 cap and ≤32 queries |
| D4 | **K08, the KST-118 PMP.** Option 1: register it in the evaluation project as a distractor for another study, as the offline baseline assumes. Option 2: register it in a second project, which turns it into a live cross-project-drop check and removes it as a distractor. | Option 1, to keep the scored comparison as designed |
| D5 | **Chunk count.** If `info()` still returns `chunks_count: null` for completed items, the checker cannot pass. The choices are to accept a documented fallback (`stats().completed` with `vectorsCount > 0` plus a P5 hit per key) through an authorized checker change, or to stop. | Decide only if P4 shows it |
| D6 | **Authorizations.** Approve, in order: (0) a local commit of the accepted implementation, so both arms deploy one recorded commit (L5 runs on it; it is not pushed); (1) registration and provisioning, with paid indexing under the $0.10 AI Search ceiling; (2) the deployment of each arm; (3) paid Sol turns under the chosen cohort cap. Push stays separate. | Each step in turn, gated on the previous checks |
