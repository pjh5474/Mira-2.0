# Phase 2 technical research (2026-11-27)

Scope: the three investigations requested with the Phase 2 approval. Evidence is labelled: **documented** (a Cloudflare page read on 2026-11-27 via a fetch agent), **verified locally** (pinned package source/types or a test run here), **not stated** (the documentation is silent), **unverified**. No billed call was made.

## 1. Workers AI Markdown Conversion (`env.AI.toMarkdown()`)
Sources: `developers.cloudflare.com/workers-ai/features/markdown-conversion/` (overview, usage/binding, usage/rest-api, how-it-works, supported-formats, conversion-options) and `.../platform/pricing/`.

| Question | Finding | Evidence |
|---|---|---|
| Formats | PDF, images (jpeg/jpg/png/webp/svg/gif/bmp), HTML/HTM, XML, XLSX/XLSM/XLSB/XLS/ET, DOCX, ODS, ODT, CSV, Numbers | documented |
| Interfaces | Workers binding `env.AI.toMarkdown(files, options)` (also `toMarkdown()` for the supported-format list) and a REST endpoint; the types are present in the pinned `@cloudflare/workers-types` | documented; verified locally (types) |
| Output | per file `{id, name, format: markdown\|text\|error, mimetype, tokens (estimate), data, error}`; options: output format, image description language, HTML selector, PDF metadata | documented |
| PDF | metadata extracted; pages parsed in sequence; if the PDF has a structure tree it is converted to semantic Markdown, otherwise text is extracted as-is | documented |
| DOCX / XLSX | listed as supported; how tables, merged cells, footnotes, sheets are represented is **not stated** | not stated |
| Page / sheet locations | **not stated**; the output carries no page markers documented, so source locations cannot be assumed | not stated |
| Scanned PDFs / OCR | **not stated** (no OCR or vision mention for PDFs). Images are described with detection + vision models (`detr-resnet-50`, `gemma-4-26b-a4b-it`) | documented for images only |
| Size / page limits | **not stated** (only an image resize threshold) | not stated |
| Korean / CJK | **not stated** | not stated |
| Cost | The overview says conversion is free for most formats; PDF, DOCX and XLSX are **not individually named**; image conversion may incur Workers AI charges beyond the free allocation. Workers AI pricing: Free and Paid plans; 10,000 neurons/day free; $0.011 per 1,000 neurons above that; no Markdown-specific price table | documented, ambiguous for PDF/DOCX/XLSX |
| Local development | whether `env.AI` in `wrangler dev` calls a remote billable session for `toMarkdown` is not stated; the project's own wrangler note says an `ai` binding opens a remote (billable) session | not stated; project note |

**Conclusion.** Whether a PDF/DOCX/XLSX spike is non-billable is **not confirmed**, so no spike was run and none is proposed as "free". Converted text is treated as a *derived representation*: every extracted fact must carry a quote that occurs in the converted text (enforced in `src/utilities/timeline/extract.ts`) and the report must say the quote comes from converted text; page and sheet locations cannot be taken from the converter, so the Document Timeline asks the extractor for a location and checks only the quote. Plan: a bounded spike (<= 10 conversions of 3 small synthetic files) inside the Document Timeline envelope, with the Workers AI usage counters read before and after, needs approval (`phase2-experiment-plan.md`, E2). Alternative text sources already available with no model: Claude Code's container (`pdftotext`, python libraries) and deterministic readers for XLSX/CSV; they cost a container start, which the Contact Directory path avoids.

## 2. `@cf/openai/gpt-oss-120b` as the Think model
| Question | Finding | Evidence |
|---|---|---|
| Is the id valid for the pinned Think? | `ThinkModelId` includes the typed Workers AI text-generation ids; `@cf/openai/gpt-oss-120b` and `-20b` are present in the pinned `AiModelList`; a `"@cf/..."` string from `getModel()` is resolved by Think's built-in `workers-ai-provider` off `env.AI` | verified locally (types and `think.js`) |
| Needs | the `ai` binding (`"ai": {"binding": "AI"}` in `wrangler.jsonc`), which is NOT configured today; Think throws a clear error without it | verified locally; the project note says the binding is remote and billable even in dev |
| Function calling | "Function calling: Yes" on the model page; a tools parameter and tool-use notes are not listed there; real tool-call behaviour through Think is **unverified** (that is the experiment) | documented (partly) |
| Context / reasoning | 128,000-token context; reasoning effort low/medium (default)/high; zero data retention | documented |
| Price | $0.35 per million input tokens, $0.75 per million output tokens (gpt-oss-20b: $0.20 / $0.30); free allocation 10,000 neurons/day shared across Workers AI; neither model is on the "paid plan required" list | documented |
| Usage accounting | Think exposes per-step usage (`onStepFinish`) and `maxSteps` per turn; the project agent reserves $0.03 per request and $0.10 per case in the case ledger, settles at measured cost, refuses a model with no listed price (no unaccounted fallback) | implemented; verified by unit tests of the pricing and ledger logic, **not** by a model run |
| Compatibility with Think features used | `getSkills()` with `skills.manifest`, `getActions()` with `kind: "durable-pause"` and `approval: true`, `pendingApprovals()` / `approveExecution()` / `rejectExecution()`: all present in `@cloudflare/think@0.24.0` types and docs; typecheck passes; **not exercised** at runtime (no `AI` binding, no model) | verified locally (types) |
| Bundle impact of the Think v0 code | +2.2 MiB uncompressed, +490 KiB gzip on the Worker (total 9.4 MiB / 1.9 MiB gzip, far below Worker limits); the XLSX library itself is 72 KB minified (20 KB gzip) | measured with `wrangler deploy --dry-run` |

Cost sanity: a routing request of 12k input / 1.5k output tokens costs about $0.0053 at list price (unit test), inside the $0.01-0.03 target, if the model behaves.

## 3. XLSX library (decision D3)
Candidates by npm metadata (2026-11-27): `write-excel-file` 4.1.1 (MIT, one dependency `fflate` MIT, last modified 2026-06), `exceljs` 4.4.0 (MIT, 21.8 MB unpacked, many Node-only dependencies: archiver, tmp, fast-csv...), `@e965/xlsx` 0.20.3 (Apache-2.0, 8 MB, a SheetJS fork), `xlsx-js-style` 1.2.0 (Apache-2.0, 2022).
**Chosen: `write-excel-file` 4.1.1 (pinned exact), `universal` entry.**
- *License:* MIT (and `fflate` MIT).
- *Workers compatibility:* the `universal` build uses only Web APIs (Blob); it imported and ran under Node here, and a deployed echo test (see the integration record) runs it in the Workers runtime. No Node built-ins are needed.
- *Bundle impact:* 72 KB minified / 20 KB gzip including `fflate`; whole-Worker delta from the library plus the utility service about +210 KiB / +46 KiB gzip.
- *Functionality required:* multiple sheets, bold/wrapped/filled cells, column widths, frozen header rows, merged note row, explicit formulas, date format: all verified by tests and by opening the result in Microsoft Excel (formula evaluated to 3, text beginning with `=` remained text, dates formatted, panes frozen).
- *Not provided (acceptable):* no reader (a future "re-import corrected workbook" would need one: a separate decision), no data validation, no images.
- *Rejected:* `exceljs` (size, Node dependencies, Workers risk); SheetJS forks (larger, reader we do not need); hand-written OOXML (more code to own than a 20 KB MIT library).
The exporter (`src/export/xlsx.ts`) is one reusable capability: sheet specs in, bytes out; string cells are always text; a formula exists only if a caller passes it explicitly; sheet names are sanitized; cell text is clipped at 32,000 characters.

## 4. Think capabilities reused instead of built
`getSkills()` (Agent Skills sources: the same `SKILL.md` files), `getActions()` with idempotency keys and durable human approval, `pendingApprovals()`/`approveExecution()`, per-turn `maxSteps`, `onStepFinish` usage, durable `submitMessages()`. Not used: Workspace tools, Codemode, messengers, sub-agents (delegation targets the existing start function, not a Think child agent).

## 5. Future model candidates: TypeSafe Jev and Cloudflare Clef (recorded only; owner 2026-11-27)
Status: **not integrated, not invoked, no dependency installed, no credential requested.** The owner has an existing TypeSafe Jev API key and has registered it in the existing Cloudflare AI Gateway; this is recorded as an available provider for future decision-model experiments. Provider credentials stay server-side and are never exposed to agents, containers or the Studio. E1 (Think routing, gpt-oss-120b) is unchanged.

Documentation read 2026-11-27 (Jev pages, Jev 1.14.0 page, Clef changelog 2026-10-01; pricing pages for Clef not read):
| Item | Finding |
|---|---|
| Jev | `typesafe/jev` (version 1.13) and `typesafe/jev-1.14.0` (adds a Box question type; image and Box inputs are beta); a structured evaluation / decision model, not a text generator: one `state` plus typed questions (`noul` yes/no probability, `choice` with probabilities and confidence, `score` with confidence); returns `answers` and token `usage`; 32,000-token context; third-party; zero data retention stated |
| Access | Workers AI binding `env.AI.run("typesafe/jev", {state, questions})`, AI Gateway REST, Unified API; provider name, BYOK/stored-key requirement and gateway billing/usage-accounting behaviour are NOT stated |
| Price | $0.042 per million input tokens (output $0.00, cached $0.00); no per-request or neuron figure; free allocation not stated |
| Korean | not stated; abstention option not stated (a "none of the above" choice could be modelled as a criterion; calibration is exactly what the comparison must measure) |
| Clef / Clef-flash | `@cf/cloudflare/clef` (27B, 64K context) and `@cf/cloudflare/clef-flash` (9B, 64K); decision models following the same "System One" API (up to 64 questions, up to four images, `noul`/`choice`/`score`); latency medians 209 ms / 39 ms (Jev 524 ms); open weights (Apache 2.0); described as a drop-in for Jev by changing endpoint and model; pricing and Korean support not stated |

Potential uses to evaluate (bounded classification and routing, never evidence): clinical document classification, Skill routing, source relevance reranking, date-role classification, evidence-support assessment, communication intent and action-item classification, low-cost preliminary quality checks.
Rules for any future use: a decision model's confidence never replaces source evidence, deterministic validation (for example the quote check in `timeline/extract.ts`), authorization or a human clinical judgement; every call participates in Mira's spending controls (a priced model in the pricing table, reservation and settlement in the case and experiment ledgers, no unaccounted fallback).
Planned comparison (after E1, separately authorized): GPT-OSS-120B vs Jev vs Clef (and Clef-flash) on identical bounded classification/routing inputs; measure Korean accuracy, abstention behaviour, confidence calibration, latency and actual cost. Before any execution verify: provider routing through the existing AI Gateway integration, authentication path, billing and usage accounting (including whether gateway-side or provider-side spend is visible to the ledger), and where the key is held.
