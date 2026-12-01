# Clinical project knowledge architecture

Research only, recorded 2026-12-01. No AI Search instance, index, service token, or spend is authorized. The current milestone remains controlled company knowledge through the case register and `readDocument`. This note specifies what would have to be true before a project knowledge index is adopted.

Sources are the Cloudflare AI Search documentation fetched on 2026-12-01. Pages used: [how indexing chunks](https://developers.cloudflare.com/ai-search/configuration/indexing/chunking/), [data source and Markdown conversion](https://developers.cloudflare.com/ai-search/configuration/data-source/), [R2](https://developers.cloudflare.com/ai-search/configuration/data-source/r2/), [metadata](https://developers.cloudflare.com/ai-search/configuration/indexing/metadata/), [filtering](https://developers.cloudflare.com/ai-search/configuration/retrieval/filtering/), [syncing](https://developers.cloudflare.com/ai-search/configuration/indexing/syncing/), [path filtering](https://developers.cloudflare.com/ai-search/configuration/indexing/path-filtering/), [multitenancy](https://developers.cloudflare.com/ai-search/how-to/per-tenant-search/), [relevance boosting](https://developers.cloudflare.com/ai-search/configuration/retrieval/boosting/), [limits and pricing](https://developers.cloudflare.com/ai-search/platform/limits-pricing/), and the Workers binding. Capability below is **documented**. Behavior on Mira's PMP, protocol, and Korean corpus is **not experimentally verified**.

## Recommendation

Use AI Search, if later authorized, as a **discovery index**. Keep the digest-pinned reader as the evidence reader. Keep the owner-confirmed controlled-document register as the authority for identity, revision, effective date, and control status.

A search hit returns a locator: object key, SHA-256, register status, and a short chunk. Think or the Judge then opens the immutable original with `readDocument` when the claim depends on a table, footnote, cell, or exact wording. `chatCompletions`, file summaries, and OCR stay off. Each of those spends or generates outside `ProjectAgent.getAIBinding()`.

Do not point an instance at the existing `MIRA_FILES` bucket. Case inputs, run artifacts, traces, and ledgers share that bucket. Index a separate governed prefix whose objects are copies or derived representations of documents the register already names.

## What Mira already enforces

The original reader (`src/runtime/read-original.py`) returns a location, clipped text, and an explicit limitation string. PDF reads are one text-layer page, or one pdfplumber table on that page. DOCX reads are a body outline, a paragraph-block window, or one body table. The DOCX limitation states that page layout, headers, footnotes, and tracked changes are not included. Tables stop at 32 rows and 16 columns. XLSX reads return stored values and do not recalculate. Originals are at most 8 MiB. A turn reads one selection at a time, and the result is bound to the booked case, the source SHA-256, and a document id.

The E3 reader comparison already showed the failure mode a Markdown path has on this corpus. On the synthetic POLAR DOCX, Word placed a footnote reference in row 4 cell 4 that resolves to the East Annex qualifier. The Markdown conversion exposed both strings, placed Controlled dates over Version, and lost the spans. On the EMBER workbook, Markdown kept row layout and omitted formulas and formatted dates. [E3 comparison](../experiments/e3-document-timeline.md)

The Judge is a separate container with the `document-review` Skill. It receives the task, the authorized sources, the template, and the artifact under review. It does not receive the writer's trace. Findings are schema-validated. Historical Gate 2 Judge spend was $0.19–$0.23. [ADR-10](../decisions.md#adr-10-judge-agent-and-document-studio-2026-11-27-all-verification-non-llm-no-paid-execution)

Phase 2 deferred RAG until a measured register existed. ADR-37 now uses that register inside the booked case. An account-wide index is a later decision, not a replacement for the register.

## 1. Chunking that keeps PMP and protocol tables and footnotes

AI Search chunking is recursive. It splits at paragraphs and then at sentences until a chunk is within the token size. The only controls are chunk size, whose range depends on the embedding model and whose Wrangler minimum is 64, and chunk overlap from 0% to 30%. There is no table, footnote, or section-aware splitter.

Overlap repeats text in neighboring chunks, and ingestion tokens count every copy. A larger chunk also multiplies generation context when `max_num_results` chunks are sent to a model. This design is for prose. A schedule-of-assessments table is one unit: header, visit columns, procedure rows, and the footnotes that qualify particular cells. A sentence split cuts that unit apart. A paragraph split still cuts a large table if the converted Markdown exceeds the chunk size.

The reader already isolates one table and still drops the footnote relationship. Markdown conversion, on the one measured synthetic DOCX, kept the footnote words and lost the anchor. Neither current path preserves a PMP or protocol table with its footnotes.

The indexing unit has to be built before AI Search sees the file:

- One derived UTF-8 file per retrieval atom: a section, or one table with its footnotes written under the table. Each footnote names its marker and the cells it qualifies.
- The file stays small enough that the configured chunk size does not split it. Overlap for these files is 0%. A repeated footnote across two chunks reads as two different qualifications.
- When a schedule exceeds the model chunk limit, split by row groups that each repeat the header and only the footnotes that qualify those rows. Record the split in the file name.
- Put study, document, revision, table number, and source SHA-256 in the object key and in R2 custom metadata. The first lines of the file repeat the same identity, so a split chunk can still be tied to the original.
- The derived file is a locator. The original bytes stay the evidence. The reader opens the recorded page, block, or table.

Cloudflare's own Markdown conversion is the wrong place to discover this structure. It runs inside indexing, after which the recursive splitter sees whatever text came out. Fidelity of that converter on merged cells, content controls, headers, and Word footnotes is not specified in the data-source page and is unverified here.

## 2. Markdown conversion and the structured reader

| Question | AI Search Markdown conversion | Current structured reader |
| --- | --- | --- |
| Role | Text for embedding and keyword search | Evidence with a location and a coverage limit |
| DOCX tables | Converted if the converter emits them. No documented cell, merge, or header-row contract | Body-table number, row and column coordinates, merge alias |
| DOCX footnotes | Not specified. The measured E3 Markdown path lost the anchor | Declared out of coverage |
| PDF | Text via conversion. OCR is optional, off by default, and billed as image-processing tokens | Text layer and detected tables. Scans are refused |
| XLSX | Converted to Markdown. E3's other converter omitted formulas and formatted dates | Stored value, formula text, cached result. No recalculation |
| Location returned | `item.key`, folder, timestamp, chunk text, score | Page, table, block, cell, sheet, or range, plus source SHA-256 |
| Size accepted | 4 MiB for DOCX, XLSX, and PDF without OCR. 10 MiB for a PDF with OCR. Plain text 10 MiB | 8 MiB original |
| Authority | A chunk can be incomplete, overlapped, or stale until the next sync | One booked selection of one registered original |

Indexing the raw protocol through the managed converter would repeat the E3 failure at corpus scale and then retrieve it. The reader remains the component that can say where a sentence sits and what it did not see. The index can only say which original is worth opening.

Content controls are a separate known reader gap: the pinned python-docx path is expected to show checkbox labels without their state. A Markdown conversion has no documented advantage on that point.

## 3. Study, site, and version permissions

Metadata filtering narrows retrieval. It is applied by the caller. It is not an authorization boundary. The multitenancy guide recommends one instance per tenant when isolation has to hold, and treats a shared instance with a folder filter as the simpler option for many small tenants. It also says a lower-bound folder comparison alone does not establish a tenant boundary. Path include rules limit what is indexed. They do not check the caller.

Documented limits that bind this design:

- Five custom metadata fields per instance. Names are case-insensitive. Reserved names are `timestamp`, `folder`, `filename`, and `file`. Changing the schema reindexes every document.
- Only the first 64 UTF-8 bytes of a string are filterable. A Korean name past about 21 syllables will not match on its tail.
- Filters combine with AND. `$in` is OR inside one field. There is no OR across fields.
- Built-in `timestamp` is the object last-modified time, truncated to the minute. It is not a clinical effective date.
- Built-in `folder` equality matches that folder, not its children. A prefix match is a `$gte` / `$lt` range.
- A search across instances accepts at most 10 instance ids.
- Workers Paid allows 1,000,000 files per instance, or 500,000 with hybrid search. The default instance allowance is 5,000, then $0.10 per extra instance per month. Namespaces are capped at 100.
- Invalid custom metadata is silently dropped. A non-numeric value in a `number` field is ignored.

Field budget, with one instance per study so `study` is not spent as a field:

| Slot | Type | Use |
| --- | --- | --- |
| `site` | text | Short site code. Long site names belong in the register, not the filter |
| `kind` | text | `protocol`, `pmp`, `sop`, `submission`, `working` |
| `version` | text | Revision label. A float collapses 3.1 and 3.10 |
| `effective` | datetime | When this revision became effective |
| `superseded` | datetime | When it stopped. Absent means current |

`number` is the wrong type for amendment labels. `timestamp` is the wrong clock for "what was in force on the visit date," because a re-upload refreshes it.

The Worker that holds the binding injects the filter from the booked case and the task's as-of date. The model does not choose the study, the site, or the version. Think and the Judge container do not receive the AI Search binding. A tool on the Worker returns the bounded chunks. Company SOPs and institutional rules live in their own instances. One turn can search the company instance, the institution instance, and the current study instance, which is inside the 10-instance cap. Searching every study in one call is outside that cap and is the wrong default for a case-scoped agent.

R2 custom metadata is `x-amz-meta-*`, set when the object is written. The schema must exist first. Unicode uses RFC 2047. The register validates every value before the put, because a bad cast disappears without an error.

Include patterns are capped at 10 and exclude patterns at 10. One prefix per study, `knowledge/studies/<studyId>/**`, stays inside that cap. Patterns are case-sensitive and match the full R2 key, which does not start with `/`.

## 4. R2 sync and deletion

An R2-backed instance syncs on a schedule. The default is 24 hours. Allowed intervals are 15 minutes, 30 minutes, 1 hour, 2, 4, 6, 12, and 24 hours. A manual job can be created at most once every 30 seconds; a sooner call returns HTTP 429 `sync_in_cooldown`. The job processes new, modified, and deleted files. Built-in storage indexes on upload and has no sync job. Deleting an instance deletes its index and leaves the R2 objects in place.

When a source object is deleted or replaced, AI Search removes the Markdown it kept for that object on the next sync. Storage billing follows what is currently indexed. Vectors and the keyword index are not part of that storage charge. The kept Markdown is billed as AI Search storage and is separate from the R2 bill for the bucket.

An instance with no search or chat traffic for 31 days pauses scheduled sync. The index stays searchable and stops learning about source changes until traffic resumes or indexing is resumed manually.

Mira's case files are append-only and addressed by hash. Superseding a protocol writes a new object. It does not overwrite the old key. Deleting the old clinical original in order to update search would destroy the record the register and the reader still need. The index stays in step by metadata and path rules:

- Current search requires `superseded` absent and `effective` at or before the task date.
- As-of search requires `effective <= asOf` and (`superseded` absent or `superseded > asOf`).
- A document that must not be retrievable is excluded by path. The R2 object remains. The D1 documentation says rows that become excluded are removed on the next full sync. The R2 and path-filtering pages do not say the same for objects that are already indexed. That removal has to be verified before a withdrawal procedure depends on it.
- After an object delete, the chunk can still be retrieved until the sync job finishes. The shortest scheduled lag is 15 minutes. A manual job is available after the 30-second cooldown.
- A service API token lets AI Search read the source bucket. The account reuses the most recently registered token when `token_id` is omitted. The token and the include prefix are created together, for the governed prefix only, under a separate owner authorization.

Pause after the backfill if nothing is being published. A publish triggers one manual sync and records the job id on the register row. Until that job succeeds, the register and the reader remain the statement of what is effective.

## 5. Cost and method for a few thousand documents

Billing on the pricing page begins 2026-12-01. Each account includes, per month, 5 million ingestion tokens, 10 GB-month of storage, 1,000 semantic queries, and 1,000 full-text queries. Beyond that: $0.75 per million base ingestion tokens, an additional $0.50 per million image-processing tokens, $2.00 per GB-month of stored extracted content, $0.75 per 1,000 semantic, vector, or hybrid queries, and $0.10 per 1,000 full-text queries. Tokens are counted on the final chunks with `cl100k_base`, after parsing, and overlap is counted in every chunk. Embedding and reranking stay inside this bill. Generation, query rewriting, and file summaries are billed through the account and the gateway.

The figures below are arithmetic on that rate. They are not a measurement of Mira's files and not an authorization.

| Corpus assumption | Tokens | Above the 5M allotment | One-time ingestion |
| --- | --- | --- | --- |
| 3,000 files × 8,000 tokens, no overlap, no OCR | 24M | 19M | $14.25 |
| The same files with 20% overlap | 28.8M | 23.8M | $17.85 |
| 200 protocols × 75,000 tokens | 15M | 10M | $7.50 |
| 2,800 files × 4,000 tokens plus those 200 protocols | 26.2M | 21.2M | $15.90 |

Storage is unlikely to be the driver at this size. Three thousand extracted files at 30 KB are about 90 MB, inside the 10 GB-month inclusion. Query cost is also small next to ingestion: the first 1,000 semantic queries each month are included, then $0.75 per thousand. A schema change, an OCR toggle, or a file-summary toggle reindexes the instance and can repeat the ingestion charge. Chunk-size changes are not documented as a full reindex on the pages read; treat them as a reprocessing risk and confirm before changing a populated instance.

File summaries are off by default, call a Workers AI model through AI Gateway, and are outside the 5M allotment. They apply to files that produce at least three chunks. Topics are repeated into chunks and can distort keyword ranking. OCR is off by default. It shares the ingestion allotment and adds the image-processing rate. Both conflict with the current gate: they are paid calls the Think ledger does not book.

Files over 4 MiB are skipped, except PDFs with OCR up to 10 MiB and plain text up to 10 MiB. Mira accepts 8 MiB originals, so a protocol the reader can open can still be absent from the index. Those originals stay on the register and the reader. The indexed object, when one is justified, is the derived text file, which is plain text and can be up to 10 MiB.

Backfill, when authorized, in this order:

1. Inventory locally: count, extension, bytes, over-4-MiB originals, and text-layer versus scan. No new Cloudflare resource.
2. Estimate `cl100k_base` tokens on the derived text, including the chosen overlap, and ask the owner to authorize that dollar figure.
3. Write the governed prefix with validated metadata. One synthetic study first.
4. Create one retrieval-only instance. Hybrid search waits until `porter` and `trigram` are compared on Korean protocol terms. The documented guidance assigns `porter` to natural language and `trigram` to code. Porter is an English stemmer. Its effect on Korean visit names and form numbers is unverified. Exact identifiers are why keyword search is worth having.
5. Sync once, read the job log for skipped and failed items, and pause or leave the schedule at 24 hours. Publish events trigger a manual sync.
6. Record query counts before the call. There is no automatic retry.

AI Search does not run inside local `wrangler dev`. The binding uses `remote: true` and reaches the deployed instance. A pilot is a cloud resource and needs the same authorization as any other new resource.

## 6. Past official submissions as Judge reference

The Judge decides whether a draft is supported. A past submission is evidence of what was submitted at that time. It is not the current requirement, and it is not an instruction. A retrieved chunk is not a finding.

The packet is an immutable prefix, `knowledge/studies/<studyId>/submissions/<packetId>/`, written once from the originals named in the submission record. Each object carries the five metadata fields of the revision that was in force, and the folder carries the packet id. The Worker filter for a historical review is that folder range plus the packet's as-of date. Working drafts live outside that prefix and are excluded from the instance, or they live in the study prefix and the historical tool sets the packet folder so drafts cannot enter.

The Judge container still does not get the binding, the writer's trace, or an AI Search answer. The Worker attaches a locator pack: key, SHA-256, register status, effective interval, score, and the chunk text labeled as a retrieval excerpt. The Judge opens the original for any statement it will cite. Current controlled procedures outrank an older submission when the question is what applies now. The submission outranks a later amendment when the question is what was filed. Boosting `timestamp` descending would prefer a re-uploaded file and is the wrong control for this. Filters select the packet. Rank is only the order inside that packet.

This preserves the ADR-10 isolation. It adds a source class the Judge can consult, with the same human boundary: submission readiness and clinical conclusions stay with the reviewer.

## 7. Accuracy across versions and time

The same visit table appears in successive amendments with small wording changes. Semantic search ranks those chunks as near duplicates. Hybrid keyword search ranks them together when the procedure name matches. Relevance boosting runs after retrieval, on at most 50 candidates, and cannot introduce a chunk the first step missed. A boost toward "newer" therefore cannot correct a result set that never contained the in-force revision. The filter has to run first.

`effective` and `superseded` are that filter. The built-in `timestamp` is not, because it tracks the R2 write. Text `version` can be filtered with `$eq` or `$in` and cannot be sorted with `asc` or `desc`; boosting allows those directions for numbers and datetimes only. The default direction, when omitted, is ascending for datetimes, which prefers the oldest revision.

Query rewriting can change the words and still leaves an explicit metadata filter in place. It stays off for version-sensitive search until a measured case shows that it preserves protocol identifiers. Overlap stays 0% on table atoms so one footnote is not retrieved as two qualifications.

A useful check, when a pilot is authorized, is one synthetic study with two protocol amendments and questions whose correct source depends on the as-of date. Score whether the returned key is the in-force revision, whether the table atom is intact, and whether the footnote stays attached to the cells it qualifies. Keep the scoring notes out of the indexed prefix. Do not put a sealed evaluation key in this workspace.

Sync lag is part of accuracy. A revision is not searchable until the job that indexes it succeeds. The register's effective date is the authority in that interval.

## What remains unresolved

- Cloudflare Markdown conversion fidelity on Korean PMP and protocol tables, merged cells, footnotes, headers, and content controls.
- Whether an R2 path-filter change deletes chunks that were already indexed.
- Korean retrieval quality for `porter` versus `trigram`.
- The embedding model's actual maximum chunk size, which the chunking page leaves model-dependent.
- How a query would be booked on the existing ledgers. The pricing page does not put AI Search queries through Mira's Think gate.

## Decision boundary

Adopting any of this requires a separate owner authorization for the instance, the service token, the prefix, and the estimated ingestion spend. Until then the case register and `readDocument` remain the project-knowledge path.
