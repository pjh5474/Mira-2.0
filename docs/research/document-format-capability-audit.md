# Document format capability audit

**Date:** 2026-12-10. **Tree:** `develop` at `1cb5136`. **Status:** investigation and planning for owner review. Nothing here authorizes implementation, paid calls, conversion, indexing or deployment.

**Method.** I inspected the Reader (`runtime/read-original.py`, `runtime/document-reader.ts`), source staging (`studio/think-sources.ts`), upload validation (`product/api.ts`, `frontend/src/components/file-field.tsx`), Writer and Judge images (`runs/agent-image/context/apt.txt`, `pip.txt`, `runtime/reader-*.txt`), preview and verification (`agents/document-agent.ts` `#postprocess`, `runtime/verify-docx.py`, `studio/output-binding.ts`, `studio/required-content.ts`), the document Skills (`skills/document/{docx,pdf,xlsx}`), workbook tools (`utilities/timeline/think-workbook.ts`) and the evaluation records (E2 conversion, E3 timeline, V2-A/B DOCX, the evals fixtures).

**Evidence labels:**
- **Implemented**: code path exists.
- **Offline**: exercised by local tests.
- **Live**: exercised with a real model or Cloudflare service.
- **Prod**: available in Production.

Most capabilities below are Implemented and Offline, and only DOCX has meaningful live evaluation.

## 1. Where formats enter and how they are read

| Stage | Exact rule today |
| --- | --- |
| Product upload | `product/api.ts` `FILE_NAME`: `.docx .xlsx .pdf .md .txt .csv .pptx`, 180-character names. The frontend `SUPPORTED` list is identical. No MIME sniffing at upload. Size and name checks only (limitations #6). |
| Studio upload | Same extensions via the Studio case API. Artifacts get a magic-bytes check (`PK` for docx, xlsx and pptx, `%PDF` for pdf; `tasks/types.ts`). |
| Registry and versions | Organization source registry: `versionId`, `sha256`, size, role, knowledge label, append-only versions (ADR-70). Format-agnostic. |
| Think direct text | `think-sources.ts` `directSource`: only `.txt` and `.md`, at most **6,144 bytes** (`MAX_SOURCE_BYTES`). Larger text is `too_large`. `.csv` is not a direct source and is `unsupported` for Think reading. |
| Think originals | `binarySource`: `.pdf .docx .xlsx`, at most 8 MiB, when `MIRA_THINK_ORIGINALS_ENABLED`. Read through the isolated Reader container. |
| Prepared representation | A registered text representation (`representation`) can stand in for a binary. It is used by earlier evaluations. |
| Reader container | Python 3.13 with pdfplumber, pdfminer.six, pypdfium2, python-docx and openpyxl, plus Poppler `pdfinfo` and `pdftotext`. 384 MiB and 7 s CPU per selection. No OCR, no LibreOffice, no image library use. |
| Writer and Judge image | LibreOffice Writer and Calc, Poppler, pandoc, qpdf, Nanum, Noto CJK and Carlito fonts, python-docx, openpyxl, PyMuPDF, pypdf, pdfplumber, pdf2image, pillow, the `docx` npm package, and Skills docx, pdf and xlsx. No pandas or markitdown, although the xlsx Skill says they are preinstalled (discrepancy). |
| Preview | `#postprocess`: a PDF is its own preview. DOCX, XLSX and PPTX deliverables up to 20 MiB are rendered to PDF by LibreOffice, bound to the artifact digest. |
| Controlled-template verification | DOCX only (`verify-docx.py`, `output-binding.ts`: "only a DOCX output can be bound to a DOCX template"). |
| Product production | `proposeDocument` output must be `.docx` (`document-production.ts`). |

## 2. Support matrix

Legend:
- **●**: implemented and exercised offline, plus live where noted.
- **◐**: partial or implemented without evaluation.
- **○**: library or agent capability only, never a Mira code path.
- **—**: none.

Columns 1–15 follow the owner's dimensions: Upload, Metadata/versions, Text, Structure, Original inspection, Visual, OCR, Evidence location, Create, Edit, Template preservation, Verification, Judge, Revision, Preview/download.

| Format | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **DOCX** | ● | ● | ● Reader blocks | ● body tables with merge aliases | ● | ◐ LibreOffice render (Writer side) | n/a | ● body block or table | ● Writer, live | ● Writer, live | ● verifier ADR-80 | ● required-content and verify-docx | ● live (V2) | ● Studio revision | ● |
| DOC (legacy) | — | ◐ registry is format-agnostic | — | — | — | ○ LibreOffice | n/a | — | — | — | — | — | — | — | — |
| **XLSX** | ● | ● | ● Reader cells | ● typed cells, formulas and cached values, sheet and range | ● | ◐ LibreOffice preview of outputs | n/a | ● sheet and A1 range up to 48 cells | ● Think workbook tool (new files only) and Writer (agent) | ○ Writer via openpyxl and Skill, never evaluated | — | ◐ recalc in Skill only | ○ Judge "reads cells" | ○ | ● |
| XLSM | — upload refused | ● | ○ | ○ | — | ○ | n/a | — | — | ○ Skill (`keep_vba=True`) | — | — | — | — | — |
| XLS | — | ◐ | — | — | — | ○ LibreOffice | n/a | — | — | — | — | — | — | — | — |
| **PDF text** | ● | ● | ● page text (`pdftotext -layout`) | ◐ estimated tables (pdfplumber) | ● | ○ pdftoppm (Writer image only) | — | ● page and detected table | ○ Writer via the pdf Skill | ○ | — | — | ◐ Judge reads PDFs | — | ● |
| PDF scanned or mixed | ● upload | ● | — "Scans need OCR and are unavailable here" | — | ◐ returns empty text | ○ | — | ◐ page only | — | — | — | — | — | — | ● |
| HWP / HWPX | — upload refused | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| CSV / TSV | ● CSV upload; TSV refused | ● | — Think: `unsupported`; Writer agent can read | — | — | — | n/a | — | ○ Writer | ○ | — | — | ○ | — | ● download |
| TXT / MD | ● | ● | ● direct, up to 6 KiB per source | n/a | n/a | — | n/a | ● line ranges via workbook quotes | ● Writer | ● | — | — | ● | ◐ | ● |
| PNG / JPG / TIFF | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |
| PPTX | ● upload | ● | — Think | — | — | ◐ LibreOffice preview of outputs | n/a | — | ○ Writer | ○ | — | — | — | — | ● |
| EML / MSG | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |

**By environment.** All ● entries are Studio-implemented. Product has the same Reader path for PDF, DOCX and XLSX originals (ADR-70), but Product production is DOCX-only. Live evaluation exists for:
- DOCX production and review (Writer comparison, V2-A/B, the Judge);
- Think originals reading on synthetic PDF, DOCX and XLSX (E1 and E3 workspace evaluations);
- Cloudflare `toMarkdown` on one fixture each of Korean PDF, DOCX and XLSX (E2).

Production availability follows the deployed flags. Originals and the specialist are off unless enabled.

## 3. Implemented and verified, by format

- **DOCX** is the only end-to-end format:
  - Reader outline, blocks and tables with merge aliases;
  - Writer creation and editing in LibreOffice and python-docx with a font-correct image;
  - the controlled-template verifier, the required-content assessment and a digest-bound preview;
  - Judge review and Studio revision.
  - Limits: the Reader omits headers, footers, footnotes, tracked changes and page numbers ("Locations use body block and table order"). E2 showed `toMarkdown` loses merged-group semantics.
- **XLSX** is solid for **reading** and **new workbook creation**:
  - The Reader returns typed cells, formulas with stored results, and sheet and range locations. It does not recalculate.
  - `buildWorkbook` and `buildTimelineWorkbook` create new workbooks with a Sources sheet whose quotes are verified against the reading.
  - **Editing an existing workbook is not a Mira code path.** It exists only as Writer agent capability (openpyxl and the xlsx Skill), never tested against a CRA log.
- **PDF text-layer:** page text and estimated tables with page locations. No OCR and no region coordinates. E2 found `toMarkdown` suitable for the tested Korean text-layer PDF, including page boundaries and note markers.
- **TXT/MD** are direct sources, but only up to 6 KiB each. That is a practical limit for real SOP text, which is why originals and prepared representations exist.

## 4. XLSX assessment: preservation and CRA workflows

**Reading (Reader, openpyxl).**

| Feature | Read today |
| --- | --- |
| Sheet names and order | ● |
| Values, types and formulas with stored results | ● (no recalculation; "a stored result can be missing or stale") |
| Number and date formats | ◐ (the cell type is reported; the display format is not) |
| Merged cells, conditional formatting, data validation, named ranges, protection, charts, filters, tables, comments | — not reported ("Formats, charts and comments are not rendered") |

**Editing an existing workbook (Writer, openpyxl), library behaviour, unverified in Mira:**

| Feature | openpyxl load and save | Status in Mira |
| --- | --- | --- |
| Sheets, order, formulas, styles, number formats, merged cells | Preserved | Unverified |
| Cached values | **Dropped** for formulas on save, so the file needs recalculation | The Skill's `recalc.py` (LibreOffice) covers it. Unverified |
| Conditional formatting, data validation, defined names, sheet protection, autofilter, tables | Generally preserved | Unverified |
| Charts, images | **Lost** unless re-created | Not handled |
| Pivot tables, slicers, external links | Partially preserved or lost | Not handled |
| Macros (XLSM) | Lost unless `keep_vba=True`, and XLSM uploads are refused | Not handled |

**CRA workflows.** Protocol Deviation Logs, Issue and Action Logs, Enrollment and Screening Logs, site trackers, payment trackers and monitoring schedules are all **append or update rows in an existing controlled workbook**. That is exactly the missing path.

The smallest safe approach is not general workbook editing. It is a **row-level update operation**: append rows or set cells in a named sheet, matched by header. It would run in the Writer container with openpyxl, followed by a deterministic **workbook preservation check** that compares the original and output. The check covers:
- sheet list and order;
- formulas outside the touched rows;
- merged ranges, validations, conditional formats, defined names and protection;
- that only the declared rows or cells changed;
- recalculation results.

It would be bound to the template like the DOCX verifier. Data reconciliation (comparing two exports) is a read-and-report task that the Reader plus a workbook output already supports.

## 5. HWP and HWPX assessment

Mira has **no HWP or HWPX path**: uploads are refused, and no parser or renderer is installed. Neither Cloudflare `toMarkdown` nor AI Search lists HWP or HWPX.

| Capability | Options (not installed) | Assessment |
| --- | --- | --- |
| Read-only extraction, HWPX | HWPX is OWPML: a ZIP of XML (sections, paragraphs, tables). Parsing needs only `zipfile` and `lxml`, both already in the Reader. | **Smallest practical step:** a Reader mode for HWPX giving the section, paragraph and table outline, with locations as section, paragraph or table indices, like the DOCX block model. No new dependency. |
| Read-only extraction, HWP 5.x | A binary OLE compound file. `pyhwp` (AGPL) or `olefile` with a custom record parser; `hwp5txt` text-only. | License (AGPL) and maintenance risk. Prefer asking institutions for HWPX or PDF exports. **Evaluate later.** |
| Visual rendering | No mature open-source renderer. LibreOffice reads HWP 5 via an import filter of limited fidelity, and HWPX poorly. | **Not currently required.** Use the institution's PDF export for visual evidence. |
| Creation or template editing | Editing HWPX XML is possible in principle. There is no validator or renderer, so the outcome cannot be verified, and conversion to DOCX does not preserve the institutional template. | **Not currently required.** Produce DOCX, or the IRB-provided form filled by a person, until a verifiable path exists. |
| Signatures and protected regions | No verification path. | Treat as human-only. |

## 6. Other formats

| Format | CRA use | Recommendation |
| --- | --- | --- |
| Scanned or mixed PDF | Signed ICFs, faxed CRFs, wet-ink logs | **Implement missing capability**, smallest first: detect "no text layer" per page (already reported) and route to a bounded OCR option. Candidates: AI Search `use_ocr` for indexing, or a Reader OCR mode. Decide after the retrieval evaluation. Visual inspection of a rendered page (pdftoppm already in the Writer image) is the complement for signatures and handwriting. |
| CSV / TSV | EDC and CTMS exports, reconciliation | **Improve existing:** read CSV and TSV through the Reader with row and column locations (a stdlib `csv` mode), and accept TSV at upload. Cheap and high value for reconciliation. |
| TXT / MD | Notes, procedures | **Improve existing:** the 6 KiB direct limit blocks real procedure text. Allow larger direct text read by line range (the workbook quote check already locates lines). |
| DOC / XLS (legacy) | Older institutional files | **Evaluate later:** convert to DOCX or XLSX with LibreOffice (already in the Writer image) as a *representation* for reading only, never as the controlled original. |
| PPTX | Investigator meeting and SIV slides | **Not currently required** beyond upload and preview. `toMarkdown` does not list PPTX. |
| PNG / JPG / TIFF | Photos of logs, temperature charts | **Evaluate later**, together with OCR. |
| EML / MSG | Sponsor and site correspondence as evidence | **Evaluate later:** an EML reader (stdlib `email`) with message identity (Message-ID, date, from, to, subject) and part locations is small. MSG needs `extract-msg`. Not before a confirmed workflow. |

## 7. Evidence traceability by format

Reuse the existing evidence reference (`source-XX-part-NN.txt`: version, digest, location, text, limitations) and the steps in the [evidence traceability assessment](evidence-traceability-gap-assessment.md). Only the location vocabulary is format-specific:

| Format | Location today | Needed addition |
| --- | --- | --- |
| DOCX | Body block N and table N, with merge aliases | Headers, footers and footnotes, if a workflow needs them |
| PDF | Page N and detected table N | Region coordinates only if visual review requires them. Page plus quote is sufficient for citation. |
| XLSX | `Sheet!A1:B2` with typed cells | None for citation. Row identity for log updates (§4). |
| HWPX | — | Section, paragraph and table indices (new Reader mode) |
| CSV | — | Row range and column header |
| Image or scan | — | Page and OCR line, flagged as OCR-derived |
| Email | — | Message-ID plus part or quoted line |

## 8. Module boundaries

- **Reader formats** stay in the isolated Reader container. Each format is one function in `read-original.py` (as today: `pdf`, `docx`, `xlsx`). New modes such as `hwpx`, `csv` and `eml` are siblings with the same `reply(location, text, limitations)` contract and `readerSelection` validation in `document-reader.ts`. There is no new Worker, Durable Object or agent per format.
- **Writer operations** stay as Skills plus deterministic scripts in the Writer image. The XLSX row update and preservation check would be `skills/document/xlsx/scripts/` and a `runtime/verify-xlsx.py` sibling of `verify-docx.py`. Output binding generalizes from DOCX templates to "template-bound output" in `output-binding.ts`.
- **ProjectAgent and DocumentAgent** gain no format logic. Format acceptance lives in `think-sources.ts` (`binarySource` and `directSource`) and `product/api.ts`.

## 9. Prioritized gaps and classification

| # | Gap or recommendation | Classification | Why |
| --- | --- | --- | --- |
| 1 | DOCX Reader, Writer, verifier, Judge and revision | **Keep existing** | The only end-to-end format with live evidence |
| 2 | XLSX reading (typed cells, formulas, ranges) | **Keep existing**, then **Verify existing** on CRA logs | Correct base; never evaluated on real log shapes |
| 3 | Existing-workbook row update plus preservation verification | **Implement missing capability** | The most common CRA spreadsheet task; no safe path today |
| 4 | Direct text limit of 6 KiB; CSV and TSV unreadable by Think | **Improve existing** | Cheap, unblocks procedures and exports |
| 5 | Scanned PDF and OCR | **Implement missing capability** after the retrieval decision | Common clinical evidence; decide the OCR route once |
| 6 | PDF table structure and Markdown representation | **Adopt available capability** (`toMarkdown`) as a complement for tagged and text PDFs, per E2 | E2 positive for the tested PDF; keep the Reader for locations |
| 7 | HWPX read-only Reader mode | **Implement missing capability**, small | Korean IRB forms; no dependency needed |
| 8 | HWP 5 binary, HWP rendering or editing | **Evaluate later** / **Not currently required** | License and fidelity risk; no verification path |
| 9 | Xlsx Skill says pandas and markitdown are preinstalled, but the image lacks them | **Verify existing** | The Writer may attempt `pip install` at run time |
| 10 | DOC/XLS conversion representation, EML/MSG, images, PPTX reading | **Evaluate later** | No confirmed workflow yet |

## 10. Minimum increments

1. **XLSX log update (offline):**
   - Synthetic Protocol Deviation Log and Issue Log templates with validations, conditional formats, merged headers, defined names and protection.
   - The Writer appends rows through a scripted openpyxl operation, and `verify-xlsx.py` checks preservation and the declared changes.
   - Studio first; Product `proposeDocument` accepts `.xlsx` only after the verifier exists.
   - Then one live Writer run under a separate spend approval.
2. **Reader text and CSV (offline):** line-range reading of larger TXT and MD, and a CSV/TSV mode with row and column locations. Workerd and Product tests.
3. **HWPX read-only (offline):** a synthetic HWPX form fixture, outline, paragraph and table locations, and evidence references.
4. **OCR route decision:** follows the [knowledge retrieval investigation](knowledge-retrieval-and-markdown-conversion.md) and its bounded `toMarkdown` and AI Search evaluation.
