# E2 synthetic document-conversion investigation

**Fixtures and protocol prepared. Remote verification is blocked pending separate owner authorization.** See the [operator runbook](e2-conversion-runbook.md) and [local fixture QC](e2-fixture-qc.md). Run E2 independently of the routing confirmation. E2 tests the fidelity of a derived text representation. Model extraction, clinical interpretation and workbook quality are outside scope.

## Converter and inputs

Cloudflare documents PDF, DOCX and XLSX input support and exposes conversion through Workers AI and a REST endpoint. The pinned Workers types expose `AI.toMarkdown(files, options)`. Cloudflare describes most conversions as free and identifies image conversion as potentially model-billed. Confirm account-specific billing and available access before any call. [Cloudflare Markdown conversion](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/), [Binding interface](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/usage/binding/)

The [source-landmark manifest](../../evals/e2-conversion/source-landmarks.json) binds three fully synthetic fixtures by byte size and SHA-256.

| Fixture | Required source landmarks |
|---|---|
| Text-layer Korean PDF | Two pages with distinct headings, a Hangul table, distinct approval and effective dates, and a footnote qualifying one row. Record page transitions and reading order. |
| DOCX | A version and date table with a merged header, two similarly named rows with different dates, and an attached note. Record row-to-header and note association. |
| XLSX | Two named sheets with repeated column names, leading-zero site IDs, date cells, a formula with a distinct displayed value and an intentionally blank cell. Record row/sheet boundaries, displayed data and any formula representation. |

Use invented identifiers and distinguish deliberate blanks from values. Freeze filename, MIME type, hash and size. Record literal source quotes and their locations from the originals. Use existing local tooling only to author or inspect these fixtures. Scanned PDFs and standalone images are outside this first run.

## Authorized-run proposal

Use one conversion per fixture in Markdown, with up to one second pass per fixture in text if needed to diagnose a representation failure. Limit to at most six attempts including failed conversions within the original $0.05 planning envelope. Use the existing REST endpoint if current credentials already authorize it and the owner approves that path. Otherwise separately approve a bounded authenticated temporary route using the existing binding. The preparation changes neither route nor credentials.

Save original files and returned artifacts byte-for-byte in a new evidence directory. Record request options, status, latency, reported units and account usage evidence before and after. If spend cannot be bounded or attributed, stop and record unknown cost. Do not infer $0 from unchanged counters alone.

Judge conversion suitability by whether each required literal and its semantic association survive. Missing or reassigned site IDs, versions, dates, row relationships or qualifying footnotes block conversion-only extraction for that format. Treat inferred page or sheet locations as unavailable. Compare the original and converted representation side by side. Prefer a format-specific existing reader where source associations cannot be preserved. If none meets the evidence bar, defer that format. Any later E3 extractor must cite the converted representation explicitly and verify quotes under its own authorization.

## API verification and reuse

The pinned Workers types, @cloudflare/workers-types 5.20261125.1, accept a named Blob through AI.toMarkdown and use conversionOptions.output.format for markdown or text. A success includes id, name, mimeType, format, tokens and data. Errors can be per-file. The result declares no page, sheet, row or coordinate map. Cloudflare describes sequential PDF page processing and optional semantic traversal of the PDF structure tree. Record exact boundary or location markers only if the returned representation supplies them. The API schema and public billing documentation do not establish access, available allowance, or actual cost on this account. [PDF conversion behavior](https://developers.cloudflare.com/workers-ai/features/markdown-conversion/how-it-works/#pdfs)

Once verified for a format, the derived representation could serve as E3 extraction input or as a shared read-only input to Clinical Utilities and Source Intelligence. Retain the original file hash, converter identity and version where available, options, derived artifact hash, and the granularity of verified source locations. Future caching can key reuse on source bytes plus converter identity and options within the existing case authorization boundary. This preparation adds no runtime integration or cache.
