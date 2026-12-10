# Paired Sol evaluation preparation

Use fresh company-test conversations with the same synthetic project, Company Knowledge versions, role, initial source selection and Reader allowance. Run one arm with ordinary `findDocuments` and one with hybrid `findDocuments`. Use the same commit, Sol model, profile, request budget and prompts in both arms. Keep the specialist off. Start without preselected answers or source roles. Preserve incomplete attempts separately.

| Pair | Existing prompt | CRA task tested |
| --- | --- | --- |
| 1 | Q06 | Metadata control with an identifiable monitoring procedure |
| 2 | Q11 | Metadata control with a template title and a version choice |
| 3 | Q02 | Content discovery for a reporting trigger and responsible role |
| 4 | Q05 | Applicable historical version, event date and calendar basis |
| 5 | Q07 | Cross-document disagreement and applicability |
| 6 | Q14 | Missing requirement in one source and search for the applicable policy |

Use the exact wording in [questions.json](questions.json). Confirm that the frozen fixture set covers each selected prompt before scheduling model calls. Label items outside the role's access and cases with unavailable sources. For the primary comparison, retain all required indexable originals in both arms and verify coverage. Run deliberate missing-index and access-revocation cases offline or score them separately. Keep independent answer criteria outside the repo and out of model context.

## Readiness steps

1. After separate approval, register the frozen synthetic fixtures through existing Product APIs. Preserve company document families, their ordered versions, effective dates, applicability and retirement state. Use the same registry and Original Reader for both arms. The inventory may explicitly exclude ineligible items, including restricted or unsupported sources. Each exclusion needs a reason and applies to index preparation only.
2. Capture a registry map with `orgId`, `projectId`, `experiment`, `namespace`, `instance`, `versions` (array of `{id, versionId, sha256}`, with `id` from the corpus manifest), and optional `excluded` (array of `{id, reason}`). Run `node scripts/knowledge-rag-readiness.mjs <registry.json>` locally to verify file digests and get immutable item keys and byte counts.
3. After separate provisioning and indexing approval, use a dedicated private AI Search namespace and instance with native built-in storage. Upload each approved original once using its generated key as the whole filename. Capture the actual settings and complete Items list as `{instanceConfig, items}`. Each item needs `key`, `status`, `chunks_count` and its available error information. Where the service omits `chunks_count` for a completed item, coverage needs one bounded verification search that returns that exact key with text (`verification` in the receipt); a missing count alone never establishes readiness. A disabled public endpoint with no endpoint ID or custom domain is the private state (Cloudflare refuses `default_domain_enabled: false` without a custom domain). kr-sol-1 commands: [execution runbook](../../docs/experiments/kr-sol-1-execution.md). Run `node scripts/knowledge-rag-readiness.mjs <registry.json> <index-receipt.json>`. Preserve the resulting coverage report. The command emits `workerConfig` only when privacy settings and indexed coverage pass. Verify the namespace and instance independently against the expected company-test account.
4. For arm A leave `MIRA_KNOWLEDGE_SEARCH` unset. For arm B use the emitted `workerConfig` JSON as `MIRA_KNOWLEDGE_SEARCH` and bind the dedicated namespace as `MIRA_KNOWLEDGE_INDEX` in company-test only. Confirm the installed binding with a separately authorized search-only smoke and check its actual response shape. Verify effective `TEST` identity, Sol model, experiment, originals enabled, specialist off, conversation ceiling, cohort ceiling and request reservation. Agree the model ceiling and separate AI Search bounds with the owner before execution. Use at most two hybrid queries per turn, pass a bounded query only and record timeouts as attempts. Close with verified Echo restoration and approved index cleanup.

## Score the paired replies

An owner or independent CRA reviewer scores material requirements, applicability and claim support before seeing which arm produced each reply. Record the precise version and location for each material claim and separately check whether every reference resolves. Compare relevant sources discovered and opened, consulted versions, unnecessary or repeated reads, end-to-end latency, search-attempt telemetry and settled model cost. Attribute search, indexing and Reader usage separately where observable. If the service omits a cost, record it as unavailable. Use the prior recall diagnostic to investigate misses, and make the decision on CRA answer quality, version selection, grounding, authorization and the effort to reach the answer.
