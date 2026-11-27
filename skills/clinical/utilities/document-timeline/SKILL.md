---
name: document-timeline
description: Build an editable document timeline and inventory (XLSX) from a case's documents - for each document version the dates of creation, registration, submission, receipt, approval, effective date and site implementation, with source quotes, conflicts and missing items, plus which version applied at a site on a given date. Use when a CRA asks which version of a protocol, ICF, institution form or plan applied, when something was approved, effective or implemented at a site, for a version history, or for a document inventory. 문서 타임라인, 버전 이력, 적용 버전, 승인일, 시행일, 기관 적용일, 문서 목록.
---

# Document Timeline and Inventory

Follow the `clinical-core` Skill. This utility never decides which document is the controlled version: it shows what the sources say, what they do not say, and where they conflict.

## What the CRA gets
An editable workbook with sheets: Overview, Timeline (one row per document family x version x site, one column per date role), Applicable version (answers to the questions asked, with basis, reasons and what to confirm), Conflicts and missing, Inventory (one row per file), Sources (every fact with file, location and quote).

## Inputs
Documents of the case (PDF, DOCX, XLSX, TXT). Optional questions of the form: document family, site, event date (for example `protocol | SIM-ALPHA | 2032-06-14`).

## Extraction (for the extraction model)
Read ONE document at a time. Return JSON only, matching `references/extraction-schema.md`. Rules:
1. Report a date only if the text states it. Copy a short exact quote that contains the date (in the document's own wording and format). Do not reformat the quote.
2. Choose the role from what the text says: 승인/approved -> approved; 시행/발효/effective -> effective; 제출/submitted -> submitted; 접수/received -> received; 등록/registered -> registered; 작성/발행/created -> created; a site activation or implementation record -> site_implemented for the named site and version. Use `status: "confirmed"` only if the quote itself names the role; otherwise `"interpretation"`.
3. A document can state dates about OTHER documents (an activation register lists versions and the dates a site started using them). Report each as a separate fact with its own `family`, `version` and `siteId`.
4. File names, modification times, FINAL/최종/서명 markers are NOT facts. Do not output them.
5. If the document states no dates, return an empty `facts` list. Never guess a year, a role or a version.
6. Keep `family` stable across documents (protocol, icf-master, icf-site, irb-form-pd, plan, register ...).

## After extraction (deterministic, not a model)
Facts are validated against the source text (quote present, quote contains the date), merged by family, version and site, checked for conflicts, order problems and missing required roles, and used to answer the applicable-version questions. A newer version whose site implementation is unknown, or whose date overlaps the event, makes the answer "cannot determine" rather than the newest or oldest version.

## Output rules
Blank = no source states it. Conflicts show every value. Interpretations are marked. Every finding states the question to resolve. The workbook states that it is decision support.
