# Knowledge retrieval and Markdown conversion: Cloudflare `toMarkdown()` and AI Search

**Date:** 2026-12-10. **Status:** investigation for owner review. This document does not authorize conversion calls, indexing, OCR, resource creation, deployment or the use of genuine clinical or company-confidential material.

**Sources.** Official documentation read on 2026-12-10 (pages dated 2026-04 to 2026-12-08):
- Markdown conversion: [overview](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/), [how it works](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/), [supported formats](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/supported-formats/), [binding](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/binding/), [conversion options](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/conversion-options/).
- AI Search: [overview](https://developers.cloudflare.com/ai-search/), [how it works](https://developers.cloudflare.com/ai-search/concepts/how-ai-search-works/), [filtering](https://developers.cloudflare.com/ai-search/configuration/retrieval/filtering/), [limits and pricing](https://developers.cloudflare.com/ai-search/platform/limits-pricing/), [Workers binding](https://developers.cloudflare.com/ai-search/api/search/workers-binding/), [syncing](https://developers.cloudflare.com/ai-search/configuration/indexing/syncing/), [chunking](https://developers.cloudflare.com/ai-search/configuration/indexing/chunking/), [metadata](https://developers.cloudflare.com/ai-search/configuration/indexing/metadata/), [namespaces](https://developers.cloudflare.com/ai-search/concepts/namespaces/), [per-tenant search](https://developers.cloudflare.com/ai-search/how-to/per-tenant-search/), [R2 source](https://developers.cloudflare.com/ai-search/configuration/data-source/r2/), [public endpoint](https://developers.cloudflare.com/ai-search/api/search/public-endpoint/).
- Repository: E2 conversion results (`docs/experiments/e2-conversion-results.md`), `product/organization.ts` `discoverDocuments`, and the [format audit](document-format-capability-audit.md).

## 1. Current knowledge path

- **Discovery (`findDocuments` → `OrganizationStore.discoverDocuments`) is metadata only.**
  - It matches up to 8 query words against document title, file name, kind, applicability, change note and site, within the conversation's project plus organization-scope documents, excluding drafts.
  - It returns version identity, domain, kind, site, labels, blinding and connection state. Content is never searched.
  - A requirement buried in section 6.2 of a 40-page SOP is found only if Think guesses the right document from its title.
- **Opening (`openDocument`)** connects a version with audited authorization (append-only).
- **Reading:** the Reader gives exact page, block, table or range text. Evidence references bind version, location and text ([gap assessment](evidence-traceability-gap-assessment.md)).

So the gap is **passage-level discovery across many documents**, not evidence reading.

## 2. `toMarkdown()` findings

| Aspect | Documented behaviour |
| --- | --- |
| API | `env.AI.toMarkdown(files, { conversionOptions })` with `{ name, blob }`, and `.supported()`. REST `POST /accounts/{id}/ai/tomarkdown`. The result has `id, name, format ('markdown' or 'text' or 'error'), mimetype, tokens, data, error`. |
| Formats | PDF; images jpeg, png, webp, svg, gif and bmp; HTML; XML; xlsx, xlsm, xlsb, xls and et; docx; ods and odt; csv; numbers. **Not listed:** HWP, HWPX, PPTX, DOC, EML, MSG, TIFF. |
| PDF | Per page in sequence. It uses the **StructTree** (tagged PDF, ISO 14289) to build semantic Markdown when present. Otherwise "we extract the text of the page as-is". **No OCR** is described. Metadata is optional. |
| Images | Object detection (`detr-resnet-50`) plus image-to-text summarization (`gemma-4-26b-a4b-it`). This is a **description, not OCR**, and is model-billed. |
| Locations | No page, sheet or coordinate map in the result schema. E2 observed explicit `Page N` headings in the PDF output and sheet headings in the XLSX output. Neither is a documented contract. |
| Cost | "Free for most format conversions". Image conversion uses Workers AI and may bill beyond the free allocation. E2 could not observe per-conversion charges (billing API 403). |
| Limits | No size or count limits are documented on these pages. |

**E2 evidence (live, one synthetic fixture each, 2026-11):**

| Fixture | Result |
| --- | --- |
| Korean text-layer PDF | **Suitable.** Korean text, table rows, note markers and page boundaries were preserved. |
| DOCX | **Suitable with restrictions.** Merged column groups were flattened, which can misassign field roles. No page numbers. |
| XLSX | **Unsuitable as evidence.** Dates became serials, formulas were lost, and there are no cell coordinates. |

**Position against the Reader:**
- **Reader capabilities that stay.** Exact page, block and table locations, typed XLSX cells and formulas, merge aliases, pinned bytes, authorization and audit. Evidence must come from the Reader.
- **Where `toMarkdown` complements it.** It gives a whole-document representation of text and tagged PDFs, and of DOCX where leaf headers are explicit, for discovery, indexing and orientation. It is cheaper than many Reader selections when Think needs to find *where* to read.
- **What can be simplified.** Nothing yet. No Reader capability should be removed on current evidence.
- **What it is not.** It is not OCR, visual inspection, original-format editing or template preservation.

## 3. AI Search capabilities and limits

| Aspect | Documented behaviour | Relevance to Mira |
| --- | --- | --- |
| Interface | Bindings `ai_search` (instance) or `ai_search_namespaces`. `search()` is **search-only**; `chatCompletions()` also generates. REST equivalents exist. Compatibility date 2026-03-27 or later. | Use `search()` only. Generation stays with Think. **No compatibility-date change is needed:** Mira's Worker already uses `2026-11-06` (`wrangler.jsonc`). |
| Retrieval | Hybrid (vector plus BM25) by default. `match_threshold` 0.4. `max_num_results` up to 50 (default 10). Optional `context_expansion` up to 3 chunks, query rewrite (off) and reranking `@cf/baai/bge-reranker-base` (off). | Suitable for "find the clause about deviation reporting deadlines". |
| Result identity | Each chunk carries `id`, `score`, `text`, `item.key` (file path), `item.timestamp` and `item.metadata` (custom fields). **No page number and no character offsets** are documented. | Location must come from Mira (§5). |
| Sources | Built-in storage (Items API, indexed immediately), R2 bucket (scheduled sync, by default every 24 h, configurable down to 15 min, manual job at most every 30 s), website or D1. | R2 sync introduces index lag. Built-in upload gives immediate, explicit control. |
| Conversion and OCR | Uses Markdown conversion. OCR is available (`indexing_options.use_ocr`, off by default; changing it reindexes everything). | The first OCR route that needs no new code, **for discovery only**. OCR is an instance-wide setting, and switching it re-indexes the whole instance. An OCR-derived passage is never verified evidence or a user-facing citation: the Reader has no OCR, so a scanned page cannot be confirmed in the original (§5). |
| Limits | PDF 4 MiB without OCR and 10 MiB with OCR; other converted formats 4 MiB. Oversized files are skipped and logged. Up to 500K files per instance with hybrid search. 5 custom metadata fields; filters match the first 64 bytes of strings. | The 4 MiB limit excludes some protocols. Larger files need splitting or stay Reader-only. Oversized, failed, missing and not-yet-indexed documents must be listed by Mira (from the index's item status against the registry), never hidden: **absence from retrieval is not absence of a requirement.** |
| Filtering | `folder` and `timestamp` built-in, plus custom fields from R2 `x-amz-meta-*` or upload metadata. Operators `$eq $ne $in $nin $lt $lte $gt $gte`. The binding page shows a different operator syntax, to be verified. | Scope filters are set by Worker code (§6). |
| Isolation | Namespaces group instances. **Instance per tenant is the recommended strong isolation** ("one tenant can never retrieve another tenant's documents"). A shared instance with folder filters is the simpler option. | Instance per organization. |
| Public endpoint | Unauthenticated `/search`, `/chat/completions` and `/mcp` on `*.search.ai.cloudflare.com`, enabled from the dashboard. Every instance "includes a built-in MCP endpoint". | Must stay **disabled**. Verify the instance setting and `default_domain_enabled`. |
| Converted copy | AI Search keeps the extracted Markdown of each file in its storage. | That is a second copy of clinical content, which matters for retention, deletion and residency (§6). |
| Pricing | **Billing started 2026-12-01.** Included monthly: 5M ingestion tokens, 10 GB-month storage, 1,000 semantic and 1,000 full-text queries. Then: ingestion $0.75/M tokens, image/OCR +$0.50/M, storage $2/GB-month, semantic or hybrid queries $0.75 per 1,000, full-text $0.10 per 1,000. Embedding and reranking are billed through AI Search; rewrite, generation and summaries through Workers AI. | Not metered by `getAIBinding()`. This is a new spend path (§7). |

## 4. Comparison with current discovery

| Need | Metadata discovery today | AI Search `search()` |
| --- | --- | --- |
| Which documents might govern this task | Good when titles and labels are informative | Good: content-ranked |
| Where in a document the requirement is | None: Think must open and read | Chunk text with the file key; the location must be recovered |
| Conditional requirements and footnotes | Only by reading | Lexical and semantic match on chunk text; qualifiers may sit in a neighbouring chunk (use `context_expansion`) |
| Version and applicability | Exact (registry) | Only as far as metadata mirrors the registry |
| Authorization and blinding | Enforced per user and conversation | None of its own: Mira must scope and reauthorize |
| Cost | Free (SQLite) | Ingestion, storage and query billing |

AI Search is likely to improve discovery of **passages** in large collections of SOPs, PMPs and protocols. Whether it materially beats title metadata for Mira's corpus is unmeasured. That is the evaluation question (§8).

## 5. Evidence location and citation feasibility

A retrieved chunk is **a pointer, not evidence**. The smallest reliable link from a chunk to a Reader location:
- **Index per version.** The object key encodes the registry version, for example `org/<org>/v/<versionId>.pdf`, so the version identity comes from the key and needs no metadata field. The five custom fields at most are `project`, `scope` (project or organization), `kind`, `site` and `status` (current or superseded). `item.key` resolves to an exact registry version.
- **Native document-level indexing first.** The first trial indexes whole documents. For PDFs, conversion emits per-page sections (E2 observed `Page N` headings; this needs confirming in AI Search chunks), so the page may be recoverable from the chunk text. Page-aligned objects (`.../v/<versionId>/p0042.md`) or other source-aligned units are evaluated **only if** the trial shows a retrieval or location gap that justifies them.
- **Verification.** Mira then opens that version and reads that page or table through the Reader under live authorization. Only the Reader text becomes an evidence reference and a citation. A chunk that cannot be confirmed in the original is discarded.
- **XLSX and DOCX.** Index only as orientation, by sheet or by DOCX block range. Citations always come from Reader cells and blocks (E2: XLSX conversion is unsuitable as evidence).

## 6. Authorization, isolation and version management

- **Instance per organization** in a dedicated namespace, created by trusted provisioning, never by the model. No public endpoint, `default_domain_enabled = false`, and no MCP exposure.
- **Scope is set by Worker code.** The retrieval adapter builds the filter from the conversation's authorized context (project ID and organization scope). The model supplies only the query text. Blinded documents are not indexed at all, or are indexed in a separate instance only for authorized roles. Folder filters are a convenience; authorization is not delegated to them.
- **Reauthorize every hit.** Map `item.key` to `versionId`. Then apply `OrganizationStore.agentAccess`, the conversation scope, blinding, the version's current status (retired or superseded) and the parent grant (for a specialist) before any chunk text reaches the model. An indexed document is not an authorized or applicable document.
- **Latest is not applicable.** The latest version is not necessarily the one that applied to a historical clinical event (a visit, a consent or a deviation date). Retrieval may surface superseded versions on purpose. Choosing the applicable version stays with the registry's effective dates and Think's reading of the originals, as in the protocol v3.0 site-implementation case of the evaluation corpus.
- **Version lifecycle.** Append a new object for a new version and delete the object of a revoked or withdrawn document. A retired or superseded version stays indexed only if history search is wanted, filtered by the `status` field above. With R2 sync, deletions take effect only at the next sync. Built-in storage with explicit upload and delete gives immediate control and is preferred for clinical material.
- **Data handling.** Indexing copies content (Markdown, embeddings) into AI Search storage. Retention, deletion on case purge and residency need an owner decision before any real material is indexed.
- **Revocation.** Revocation stays enforced by Mira's reauthorization at query time. Index removal is hygiene, not the control.

## 7. Costs and accounting

- **Ingestion:** about 500–1,000 tokens per page, so a 40-page SOP is roughly 30K tokens. 5M included tokens covers roughly 150 such documents per month, then $0.75 per M (about $0.02 per SOP). OCR adds $0.50 per M on OCR text.
- **Queries:** 1,000 hybrid queries included, then $0.75 per 1,000 (about $0.00075 per query). Reranking is billed through AI Search.
- **Accounting.** None of this passes through `getAIBinding()` or the per-request reservation. A retrieval adapter must count searches per request against a separate, explicit budget: a query count ceiling per request plus a monthly cohort ceiling. They must be recorded in the request record like Reader reads. Query rewrite and generation stay off.
- **`toMarkdown`.** Free for documents, image paths billed. Per-call cost is unobservable on this account (E2). Keep image conversion off.

## 8. Recommended minimal increments

1. **Offline preparation: done (2026-12-10), [evals/knowledge-retrieval](../../evals/knowledge-retrieval/README.md).**
   - The corpus reuses the synthetic sim-kestrel company knowledge set in place (Korean PDF SOPs, project plan, IRB policy, protocol excerpt, register, DOCX/XLSX templates in two versions, site records) and adds two generated distractors: a superseded SOP and another study's plan. That is 18 documents.
   - 14 Korean and English questions cover tables, similar deadlines, calendar vs business days, conditional applicability, version history, conflicts, cross-document answers, distractors and absence.
   - 34 evaluator-only landmarks, verified against the reference extraction (34/34).
   - The scorer covers document recall@k, applicable version, passage and condition recall, location accuracy, distractor passages, citation precision, Reader reads, cost and latency.
   - Arm A baseline (metadata discovery, offline): required-document recall@5 0.68, all required in top 5 0.57, passage recall 0.
   - Not yet covered: a scanned PDF and an OCR case. Add one synthetic scanned page with the bounded run.
2. **Bounded conversion run (needs approval):**
   - `toMarkdown` over the 16 convertible corpus files without images: the TXT files need no conversion.
   - Score landmark fidelity (`verify` against the Markdown) and compare with the Reader's reading at the same locations.
   - Documents are "free for most format conversions"; ceiling **$0.05**.
3. **Bounded AI Search trial (accepted in principle, $0.10; runs after its own prerequisites):** a model-free retrieval stage.
   - **Setup:** one instance in a dedicated non-Production namespace, built-in storage (no sync source), **document-level indexing only**. Public endpoint, default domain and OCR off.
   - **Arm B:** the 14 questions with `search()`, hybrid, then with reranking: 28 queries, scripted, no retries.
   - **Reader check of B:** each top hit's page or block is read with the original Reader, locally, against the same files. This measures whether a hit points at the landmark, with no model involved.
   - **Scoring and cleanup:** score with `knowledge-retrieval-score.mjs`, record oversized, failed or unindexed items, then delete the instance.
4. **Agentic comparison of A and C (needs its own approval and model budget):** the system-level question.
   - **Arm A:** today's discovery (`findDocuments`) plus the original Reader.
   - **Arm C:** the same, plus AI Search hits as pointers, verified by the Reader before any citation.
   - **Held equal:** the same Think model and profile, the same registered corpus and evidence scope, the same questions, and the same **Reader allowance per question** (for example 4 selections). Only the search tool differs.
   - **Measured:**
     - required evidence actually read;
     - applicable version;
     - conditions covered;
     - citation accuracy (ADR-85 references);
     - Reader calls, latency and cost.
   - **Not evidence of improvement:** arm A's offline metadata baseline has passage recall 0 by construction, because metadata returns documents, not passages. That shows nothing about the system; only the agentic A-versus-C comparison does.
   - **What it needs:**
     - the small `searchKnowledge` adapter (below) behind a disabled flag;
     - about 14 × 2 turns × ~3 Luna calls ≈ $0.25, or ≈ $0.10 for a 6-question subset.
   - **Gate:** run it only if stage 3 shows that B locates required passages materially better than metadata.

**Budget enforcement for stages 2 and 3 (checked 2026-12-10 against Cloudflare documentation).**
- **No platform cap exists for these services.**
  - Cloudflare spending limits cover only Workers and Durable Objects.
  - AI Gateway spend limits cover model requests routed through a gateway. They cover neither `toMarkdown` nor AI Search ingestion or queries.
  - Budget alerts only send email, are computed daily, and arrive the day after the threshold.
- **The ceilings are therefore enforced by bounding units.** The runner scripts must:
  - submit only the manifest's files;
  - convert each file once, with no image files and no retries;
  - make exactly the scripted 28 queries;
  - use no sync source (no recurring ingestion);
  - delete the instance at the end and confirm the deletion.
- **Worst case even if the account's included allowance were already used:**

  | Stage | Units | Cost |
  | --- | --- | --- |
  | AI Search ingestion | ~60K tokens × $0.75/M | ~$0.05 |
  | AI Search queries | 28 × $0.75/1,000 | ~$0.02 |
  | `toMarkdown` | 16 document files, no images | $0 (documented as free for document formats) |

  AI Search totals about $0.07, under its $0.10 ceiling.
- **Before running:**
  - the owner confirms in **Billing → Billable Usage** that the month's AI Search usage leaves the included allowance (5M ingestion tokens, 1,000 hybrid queries) largely unused;
  - set a budget alert as a backstop.
- **Stop rule:** the runner stops at the first unexpected error or unexpected item count, and deletes the instance.

5. **Decision point:** adopt only if retrieval materially improves location of requirements over metadata discovery and the Reader confirms the located passages.

**Adapter shape (if adopted).**
- One function module, `product/knowledge-search.ts`: `searchKnowledge(scope, query, limits) → [{ versionId, location?, snippet, score }]`.
- It is called by a new `searchKnowledge` tool beside `findDocuments` (in the planned `product-tools.ts` extraction). It is admitted like the other Product tools, scoped and reauthorized by `OrganizationStore`, and counted per request.
- Snippets are labelled "retrieved text, not evidence; open and read to cite".
- The specialist gets it only through its parent grant, limited to granted versions.
- There is no new Worker, Durable Object or vector database.

## 9. Existing modules to reuse

| Module | Reused for |
| --- | --- |
| `OrganizationStore` (`discoverDocuments`, `agentAccess`, `attachSource`, audit) | Scope and reauthorization |
| Registry `versionId` and `sha256` | Index keys and metadata |
| Reader (`read-original.py`, `#readForTurn`) | Evidence |
| Persistent evidence references (`ev-NNNN` on `think_reader`, ADR-85) | Citations: an AI Search hit becomes evidence only through a Reader selection with its own reference |
| `think-sources.ts` catalog | Sources available to the turn |
| `findDocuments` / `openDocument` tools | Tool surface |
| Request records | Counting |
| E2 landmark method and fixtures | Evaluation |

## 10. Owner decisions outstanding

1. Approve the bounded `toMarkdown` run (§8.2) and the AI Search trial (§8.3), each with a spend ceiling and a non-Production namespace.
2. Choose built-in storage or R2 sync, and per-document or per-page indexing (after the trial).
3. Decide data handling: whether converted copies of company and project documents may be held in AI Search storage, with retention and purge rules.
4. (Resolved: the Worker's compatibility date `2026-11-06` already satisfies the AI Search binding's minimum, so no change is needed. Adding the binding itself is a separate reviewed configuration change.)
5. Set the retrieval budget: queries per request and a monthly ceiling.
6. Decide how blinded documents are handled in the index.
