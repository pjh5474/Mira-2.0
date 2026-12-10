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
| Interface | Bindings `ai_search` (instance) or `ai_search_namespaces`. `search()` is **search-only**; `chatCompletions()` also generates. REST equivalents exist. Compatibility date 2026-03-27 or later. | Use `search()` only. Generation stays with Think. Requires a compatibility-date change, which is a separate decision. |
| Retrieval | Hybrid (vector plus BM25) by default. `match_threshold` 0.4. `max_num_results` up to 50 (default 10). Optional `context_expansion` up to 3 chunks, query rewrite (off) and reranking `@cf/baai/bge-reranker-base` (off). | Suitable for "find the clause about deviation reporting deadlines". |
| Result identity | Each chunk carries `id`, `score`, `text`, `item.key` (file path), `item.timestamp` and `item.metadata` (custom fields). **No page number and no character offsets** are documented. | Location must come from Mira (§5). |
| Sources | Built-in storage (Items API, indexed immediately), R2 bucket (scheduled sync, by default every 24 h, configurable down to 15 min, manual job at most every 30 s), website or D1. | R2 sync introduces index lag. Built-in upload gives immediate, explicit control. |
| Conversion and OCR | Uses Markdown conversion. OCR is available (`indexing_options.use_ocr`, off by default; changing it reindexes everything). | The first OCR route that needs no new code, for discovery only. |
| Limits | PDF 4 MiB without OCR and 10 MiB with OCR; other converted formats 4 MiB. Oversized files are skipped and logged. Up to 500K files per instance with hybrid search. 5 custom metadata fields; filters match the first 64 bytes of strings. | The 4 MiB limit excludes some protocols. Larger files need splitting or stay Reader-only. |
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
- **Index per version.** The object key encodes the registry version, for example `org/<org>/v/<versionId>.pdf`. Custom metadata (5 fields at most) carries `version_id`, `project`, `scope` (project or organization), `kind` and `site`. `item.key` then resolves to an exact registry version.
- **Location from the page structure.** For PDFs, conversion emits per-page sections (E2 observed `Page N` headings; this needs confirming in AI Search chunks). The page can then be inferred from the chunk text only if page markers survive chunking. If they don't, the fallback is to **index one object per page** (`.../v/<versionId>/p0042.md`, produced by the Reader or by `toMarkdown` per page). The key then carries the page. This is the "smallest source-aligned representation", and it is the main design decision to test.
- **Verification.** Mira then opens that version and reads that page or table through the Reader under live authorization. Only the Reader text becomes an evidence reference and a citation. A chunk that cannot be confirmed in the original is discarded.
- **XLSX and DOCX.** Index only as orientation, by sheet or by DOCX block range. Citations always come from Reader cells and blocks (E2: XLSX conversion is unsuitable as evidence).

## 6. Authorization, isolation and version management

- **Instance per organization** in a dedicated namespace, created by trusted provisioning, never by the model. No public endpoint, `default_domain_enabled = false`, and no MCP exposure.
- **Scope is set by Worker code.** The retrieval adapter builds the filter from the conversation's authorized context (project ID and organization scope). The model supplies only the query text. Blinded documents are not indexed at all, or are indexed in a separate instance only for authorized roles. Folder filters are a convenience; authorization is not delegated to them.
- **Reauthorize every hit.** Map `item.key` to `versionId`. Then apply `OrganizationStore.agentAccess`, the conversation scope, blinding, the version's current status (retired or superseded) and the parent grant (for a specialist) before any chunk text reaches the model. An indexed document is not an authorized or applicable document.
- **Version lifecycle.** Append a new object for a new version and delete the object of a revoked or withdrawn document. A retired version stays indexed only if history search is wanted, filtered by a `status` field. With R2 sync, deletions take effect only at the next sync. Built-in storage with explicit upload and delete gives immediate control and is preferred for clinical material.
- **Data handling.** Indexing copies content (Markdown, embeddings) into AI Search storage. Retention, deletion on case purge and residency need an owner decision before any real material is indexed.
- **Revocation.** Revocation stays enforced by Mira's reauthorization at query time. Index removal is hygiene, not the control.

## 7. Costs and accounting

- **Ingestion:** about 500–1,000 tokens per page, so a 40-page SOP is roughly 30K tokens. 5M included tokens covers roughly 150 such documents per month, then $0.75 per M (about $0.02 per SOP). OCR adds $0.50 per M on OCR text.
- **Queries:** 1,000 hybrid queries included, then $0.75 per 1,000 (about $0.00075 per query). Reranking is billed through AI Search.
- **Accounting.** None of this passes through `getAIBinding()` or the per-request reservation. A retrieval adapter must count searches per request against a separate, explicit budget: a query count ceiling per request plus a monthly cohort ceiling. They must be recorded in the request record like Reader reads. Query rewrite and generation stay off.
- **`toMarkdown`.** Free for documents, image paths billed. Per-call cost is unobservable on this account (E2). Keep image conversion off.

## 8. Recommended minimal increments

1. **Offline preparation (authorized now, no calls).**
   - A synthetic clinical corpus of about 12 documents:
     - tagged and untagged text PDFs, a multi-page table PDF, a scanned PDF image, a mixed PDF;
     - Korean and English SOP, PMP, protocol and monitoring plan, a DOCX and an XLSX;
     - a landmark manifest per document in the E2 style: literals, conditions, footnotes, dates and their page or cell locations;
     - 15 discovery questions with known answer locations.
   - An offline scorer for landmark fidelity and for discovery recall@k against the manifest.
   - A retrieval adapter design (below), stubbed behind the existing `findDocuments` contract.
2. **Bounded conversion run (needs approval, under $0.05):** `toMarkdown` on the synthetic corpus without images. Score fidelity against the manifest and against the Reader's output for the same locations.
3. **Bounded AI Search trial (needs approval):**
   - One instance in a dedicated non-Production namespace, built-in storage, public endpoint off.
   - Index the synthetic corpus twice: per document and per page.
   - Run the 15 questions with `search()` (hybrid, then with reranking). Measure recall@5, page-location accuracy and latency.
   - Compare against metadata discovery.
   - Expected cost is within the included allowance, which is about $0. OCR on the one scanned fixture only.
   - Delete the instance after the run.
4. **Decision point:** adopt only if retrieval materially improves location of requirements over metadata discovery and the Reader confirms the located passages.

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
| Evidence references (`source-XX-part-NN.txt`) | Citations |
| `think-sources.ts` catalog | Sources available to the turn |
| `findDocuments` / `openDocument` tools | Tool surface |
| Request records | Counting |
| E2 landmark method and fixtures | Evaluation |

## 10. Owner decisions outstanding

1. Approve the bounded `toMarkdown` run (§8.2) and the AI Search trial (§8.3), each with a spend ceiling and a non-Production namespace.
2. Choose built-in storage or R2 sync, and per-document or per-page indexing (after the trial).
3. Decide data handling: whether converted copies of company and project documents may be held in AI Search storage, with retention and purge rules.
4. Approve the compatibility-date change the AI Search binding requires (2026-03-27 or later) as a separate, reviewed change.
5. Set the retrieval budget: queries per request and a monthly ceiling.
6. Decide how blinded documents are handled in the index.
