# ADR-88 Knowledge RAG on by default in development and testing

**Owner decision, 2026-12-10 (correction to the kr-sol-1 closure).** The kr-sol-1 assessment stands: hybrid retrieval gave a small, non-material gain (11.42 against 11.25 of 12) on an 18-document corpus. A result on a corpus that small does not justify disabling retrieval for product development. Knowledge RAG is therefore **on by default in company-test**, the development and testing environment. Its practical contribution will be judged naturally as the corpus and CRA workflows grow. There will be no standalone RAG evaluation, optimization cycle or extended regression test. Production activation remains a separate decision. [kr-sol-1 assessment](../experiments/kr-sol-1-execution.md#assessment-and-closure-2026-12-10)

## What is on

- **Retrieval.** Native hybrid search (vector plus trigram keyword, RRF, `and` match, threshold 0.4) is added to `findDocuments`. Reranking, query rewrite, summarization, cache and OCR stay off, and no public endpoint is configured. The kr-sol-1 settings are kept.
- **Kept as they were:** metadata discovery, used as the default list and as the fallback; live registry validation of every candidate (version, digest, access, blinding, retirement, personal drafts); and Original Reader as the only evidence path.
- **Gate.** Search runs when the `MIRA_KNOWLEDGE_INDEX` namespace binding is present, `MIRA_ENV` is `company-test` and `MIRA_ENV_INDICATOR` is `TEST`. The binding is checked in under `env.company-test` only. Production (`company-dev`) and mira-dev have no binding.
- **Index.** One persistent private instance, `mira-knowledge`, in namespace `mira-company-test`. Each organization's items sit under their own folder, `k<first 16 hex of sha256(orgId)>/<versionId>-<sha256>.<ext>`, which keeps keys within AI Search's 128-character limit. Every search is filtered to the caller's folder, and the adapter drops any key from another folder.
- **Ingestion.** Native asynchronous indexing is used throughout. Every uploaded version (project documents and Company Knowledge) is queued with `items.upload` right after registration. This is best effort: a failure never fails the upload. Blinded documents are not indexed, and drafts never pass through the upload path. Documents that already existed are queued once through the admin route `POST /api/admin/knowledge-index/backfill` (`node scripts/knowledge-index.mjs backfill`). Uploads are upserts under the same key.

## Initial contents (owner decision, 2026-12-10: keep both)

The backfill indexed 33 versions, all completed with no errors:
- the kr-sol-1 evaluation organization's 18 synthetic documents (sim-kestrel plus two distractors);
- the nf-live organization's 15 SYN-101 versions.

Both corpora stay indexed and are used in the Think, Writer and Judge integration. The kr-sol-1 answer key was never registered and is not indexed.

## What was removed

The evaluation-only layer is gone: the `MIRA_KNOWLEDGE_SEARCH` inventory (experiment, org and project binding, plus the approved key list), the derived deploy configuration and the `--knowledge-search` mode flag. The mode scripts now check that RAG is effective on company-test and absent elsewhere. The kr-sol-1 tooling under `runs/kr-sol-1/` stays as preserved evidence.

## Accepted limits (deferred)

- Retired, superseded and deleted versions stay in the index. The registry filters them out at discovery, open and read, and the index is not cleaned up.
- The status route does not report indexing failures. Use `node scripts/knowledge-index.mjs status`.
- AI Search usage is billed outside the Think ledger and is read from Billable Usage.
- Folder isolation narrows the search, but authorization still comes from the registry and not from the index.

**Supersedes** the default-off clause of the [kr-sol-1 decision](../experiments/kr-sol-1-execution.md#assessment-and-closure-2026-12-10) and the evaluation-scoped switch of [ADR-87](adr-087-native-foundation-acceptance-and-knowledge-rag-planning.md). Code: `src/product/knowledge-search.ts`, `src/product/api.ts` (`store`), `src/index.ts` (backfill), `wrangler.jsonc` (`env.company-test.ai_search_namespaces`), `scripts/knowledge-index.mjs`.
