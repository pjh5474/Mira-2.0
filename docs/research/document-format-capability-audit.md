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

**By environment.** Three layers must not be conflated:
- **Product production** is DOCX-only: `proposeDocument` accepts only a `.docx` output. Product reads PDF, DOCX and XLSX originals through the same Reader as Studio (ADR-70).
- **The Writer** (Studio tasks, and Product production through it) is a general agent in a container with LibreOffice, openpyxl, python-docx and the Skills. It can already create or edit XLSX, PDF and other files. No Mira code path verifies those outputs, except DOCX.
- **Studio workbook generation** (`buildWorkbook`, `buildTimelineWorkbook`) is a deterministic Think tool that creates *new* workbooks with a verified Sources sheet. It is not workbook editing.

All ● entries are Studio-implemented. Live evaluation exists for:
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

**Editing an existing workbook (Writer, openpyxl 3.1.5): offline probe, 2026-12-10.**

Method: a load, append-one-row and save round trip inside the local Writer image (`mira-agent-writer:5dbaa8f`, `--network none`). It was run on three workbooks:
- an openpyxl-authored workbook with a bar chart, a PNG image, a list validation, a conditional format, a merged header, a defined name, a table, a comment, sheet protection and a formula;
- the same workbook rewritten by LibreOffice Calc in the image, so the parts are not openpyxl's own;
- the synthetic Protocol Deviation Log template (`T_KS_014_02_02 V2.1`: 2 sheets, 5 validations, merged header cells).

| Feature | Result of the round trip | Note |
| --- | --- | --- |
| Sheets, order, merged cells, formulas, validations, conditional formats, defined names, tables, protection, comments | **Preserved** in all three | Counts and ranges identical |
| Charts and images | **Preserved** (1 chart, 1 image before and after, in both the openpyxl- and the LibreOffice-written file) | The earlier assumption that they are lost was wrong for these cases |
| Chart styling parts (`chartN` `style`/`colors`), custom document properties (`docProps/custom.xml`) | **Dropped** from the LibreOffice-written file | Chart appearance may revert to defaults; custom properties holding document numbers or classification would be lost |
| Comment shapes (VML) and shared strings | Rewritten in openpyxl's form | Content preserved |
| Cached formula values | Dropped on save (openpyxl behaviour) | Needs recalculation (`recalc.py` with LibreOffice) before review |
| Append position | `max_row` follows the validation range (row 200), so a naive append lands on row 201 | Find the last data row by content |
| Pivot tables, slicers, external links, shapes, macros (XLSM) | Not probed | Real Excel-authored files need a check; XLSM uploads are refused |

**Sources of the remaining uncertainty.** Excel-authored workbooks were not available offline. The probe shows what to verify, not that every workbook survives.

**Skill discrepancy: confirmed.** In the image, `pandas` and `markitdown` are not importable and the `markitdown` command is missing. The xlsx Skill says they are preinstalled and tells the agent not to install them. Corrected (owner-approved): Mira's build step rewrites the four statements to say that openpyxl and LibreOffice are installed and that pandas and markitdown are not, and must not be installed. The vendored reference copy in `skills/document/xlsx/` stays byte-identical to upstream.

**CRA workflows.** Protocol Deviation Logs, Issue and Action Logs, Enrollment and Screening Logs, site trackers, payment trackers and monitoring schedules are all **append or update rows in an existing controlled workbook**. That is exactly the missing path.

**Approach: agent-driven editing with proportionate verification, before any row-update engine.**
1. **Writer harness and Skill first.** The Writer can already edit a workbook with openpyxl under the xlsx Skill. Correct the Skill (above) and add workbook-update guidance: find the last data row by content, keep validations and formats, recalculate, and do not rewrite untouched sheets.
2. **Proportionate preservation check.** A deterministic `verify-xlsx.py`, sibling of `verify-docx.py`, compares the original and the output. It checks:
   - sheet list and order;
   - formulas outside the touched rows;
   - merged ranges, validations, conditional formats, defined names, protection, charts and images;
   - the package parts that disappeared (as in the probe above);
   - that only the declared rows or cells changed.

   It is bound to the template like the DOCX verifier.
3. **A dedicated row-update operation** (append or set cells, matched by header) only if Writer runs show that agent editing is unreliable on CRA logs.

Data reconciliation (comparing two exports) is a read-and-report task that the Reader plus a workbook output already supports.

## 5. HWP and HWPX assessment

Mira has **no HWP or HWPX path**: uploads are refused, and no parser or renderer is installed. Neither Cloudflare `toMarkdown` nor AI Search lists HWP or HWPX.

| Capability | Options (not installed) | Assessment |
| --- | --- | --- |
| Read-only extraction, HWPX | HWPX is OWPML: a ZIP of XML (sections, paragraphs, tables). Parsing needs only `zipfile` and `lxml`, both already in the Reader. | **Smallest practical step:** a Reader mode for HWPX giving the section, paragraph and table outline, with locations as section, paragraph or table indices, like the DOCX block model. No new dependency. |
| Read-only extraction, HWP 5.x | A binary OLE compound file. `pyhwp` (AGPL) or `olefile` with a custom record parser; `hwp5txt` text-only. | License (AGPL) and maintenance risk. Prefer asking institutions for HWPX or PDF exports. **Evaluate later.** |
| Visual rendering | No mature open-source renderer. LibreOffice reads HWP 5 via an import filter of limited fidelity, and HWPX poorly. | **Not currently required.** Use the institution's PDF export for visual evidence. |
| Creation or template editing | Editing HWPX XML is possible in principle. There is no validator or renderer, so the outcome cannot be verified, and conversion to DOCX does not preserve the institutional template. | **Deferred, not unnecessary.** Korean institutions require HWP/HWPX forms, so this is a real later need. Until a verifiable path exists, produce DOCX, or have a person fill the IRB-provided form. Read-only HWPX comes first. |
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

Reuse the persistent evidence reference (`ev-NNNN` on the `think_reader` row: version, digest, location, selection, text digest, limitations; ADR-85) and the steps in the [evidence traceability assessment](evidence-traceability-gap-assessment.md). Only the location vocabulary is format-specific:

| Format | Location today | Needed addition |
| --- | --- | --- |
| DOCX | Body block N and table N, with merge aliases | Headers and footers (document number, version and effective date often live there), footnotes and endnotes (conditions and exceptions), and tracked revisions and comments (draft or review state). Each would be a separate Reader location kind; the Reader reports today that they are omitted. |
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
| 8 | HWP 5 binary reading; HWP/HWPX rendering, creation and editing | **Evaluate later** / **Deferred** | License and fidelity risk; no verification path yet; a real need for Korean institutional forms |
| 9 | Xlsx Skill says pandas and markitdown are preinstalled, but the image lacks them | **Fixed in the build** (owner-approved 2026-12-10) | `XLSX_SKILL_FIX` in `setup.ts` corrects the pinned upstream Skill after it is copied, on both install routes; verified offline against the upstream text in the local Writer image. Effective at the next authorized image build. No dependency added |
| 10 | DOC/XLS conversion representation, EML/MSG, images, PPTX reading | **Evaluate later** | No confirmed workflow yet |

## 10. Minimum increments

1. **XLSX log update (offline):**
   - Correct the xlsx Skill's library statement and add workbook-update guidance.
   - Synthetic Protocol Deviation Log and Issue Log templates with validations, conditional formats, merged headers, defined names, protection, a chart and custom document properties.
   - The Writer agent updates rows under the Skill, and `verify-xlsx.py` checks preservation (including dropped package parts) and the declared changes. A scripted row-update operation only if agent editing proves unreliable.
   - Studio first; Product `proposeDocument` accepts `.xlsx` only after the verifier exists.
   - Then one live Writer run under a separate spend approval.
2. **Reader text and CSV (offline):** line-range reading of larger TXT and MD, and a CSV/TSV mode with row and column locations. Workerd and Product tests.
3. **HWPX read-only (offline):** a synthetic HWPX form fixture, outline, paragraph and table locations, and evidence references.
4. **OCR route decision:** follows the [knowledge retrieval investigation](knowledge-retrieval-and-markdown-conversion.md) and its bounded `toMarkdown` and AI Search evaluation.

**Owner decision (2026-12-10).** These are recorded as high-value **later** capabilities, not part of the current increment:
- XLSX workbook editing and template preservation (item 1, Skill and Writer harness first);
- read-only HWPX (item 3);
- scanned PDF and OCR (item 4);
- direct CSV reading and removal of the 6 KiB direct-text limit (item 2).

Broad format expansion is not started. Evidence references (`ev-NNNN`, ADR-85) apply to every new Reader mode without change: only the location vocabulary in §7 is format-specific.
