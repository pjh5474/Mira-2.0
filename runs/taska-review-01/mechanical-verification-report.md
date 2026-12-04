# Task A Standalone Review 01: mechanical verification report

Prepared 2026-12-02 in Phase 2, offline, with no model calls. Machine output: `mechanical-verification.json`, produced by `mechanical-verify.py`. Trace checks: `boundary-check-output.txt`, produced by `boundary-check.py`.

## Scope

**Mechanical only.** A quoted string that occurs in the cited source shows that the reviewer quoted the source accurately. It does **not** show that the source supports the finding, that the finding is correct, or that its severity or category is right. Semantic validity is left to the independent Grok and GPT assessments.

This report does not compare the findings with the owner-only reference, and it contains no semantic scoring.

## Inputs to this check (unchanged originals)

| Item | SHA-256 |
| --- | --- |
| `artifacts/review/findings.json` (18,831 bytes) | `def894da08a93a3aacfe9292588653d5be5bddb7cc159313bca76359a182e7c5` |
| `artifacts/review/findings.md` (16,753 bytes) | `bbcd71be64ba919a9f1f9e6273a8c17a5f77246b85b7ddd48fb3c2654e66ff1e` |
| Run trace `review-trace.jsonl` | `83e16f53ca6c77ee4480c05a313fea6734ee87c8015a1a9bfb7be13e95720e92` |

- **Sources:** the 24 packet originals in `C:\Users\user\Documents\independent-eval\NLX-441-202\task-a-agent-input\` (24 of 24 hashes OK) and the two documents under review in `prepared/documents-under-review/` (hashes OK).
- **Integrity:** both review outputs still match the frozen evidence manifest `docs/experiments/taska-review-01-evidence.sha256`.

## 1. Output contract: `document-review` Skill schema

| Check | Result |
| --- | --- |
| Top-level keys `reviewedArtifacts`, `findings`, `verifiedOk`, `notChecked` | Present, all arrays, with no extra keys. |
| `reviewedArtifacts` | Equal to the two documents under review. |
| Findings | 10, with IDs F-01 to F-10, unique and in `F-nn` format. |
| Finding keys | All ten schema keys present in every finding, with no extra keys. Every finding has non-empty claim, problem, location and recommendation. |
| `category`, `severity` and `confidence` | All values are within the Skill's enumerations. |
| Evidence items | 26, each with exactly `file`, `location` and `quote`. |
| `verifiedOk` and `notChecked` | 13 and 7 entries. |
| **Deviation** | **F-10's `artifact` names both documents, separated by `"; "`.** The schema expects a single file. The content is unambiguous: both names are reviewed artifacts. |

Category, severity and confidence counts (mechanical only):

| Item | Count |
| --- | --- |
| Category `evidence_correction` | 5 |
| Category `human_confirmation` | 2 |
| Category `format_defect` | 2 |
| Category `missing_evidence` | 1 |
| Severity `major` | 6 |
| Severity `minor` | 4 |
| Severity `blocker` | 0 |

**Result:** the output contract is met, with one minor schema deviation (F-10).

## 2. Quoted evidence against the cited original sources (26 items)

Text was extracted from each source as follows:
- **PDF:** `pdftotext`, in both layout and raw mode.
- **XLSX:** cell values, one row per line.
- **DOCX:** paragraphs, tables, headers and footers.

Comparison normalizes whitespace, case, typographic quotes and dashes.

| Status | Count | Items |
| --- | --- | --- |
| Exact match in the cited file | 24 | All except the two below. |
| Composite quote, every part found | 1 | F-01, evidence 3. A-02 rows 104-005 and 104-008: "Week 2 \| 2026-04-20; Week 2 \| 2026-04-23" joins cells from two rows. Each value is in its named row. |
| Composite paraphrase, values found | 1 | F-02, evidence 1. A-08 Denise Cho GCP: `Expiry 2026-04-30; header "Printed 14 April 2026"` is not verbatim. "Expiry" is the column header, 2026-04-30 is in the named row, and "Printed 14 April 2026" is verbatim in the sheet header. |
| Not found | 0 | |
| Cited file missing from the case | 0 | Every cited file is one of the 26 inputs. |

**Row-scoped spreadsheet check:** for each spreadsheet item with a row key, every date and "Week n" value in the quote occurs in the named row. This covers the A-02 rows 104-003, 104-007, 104-005 and 104-008, and the A-08 Denise Cho GCP row.

## 3. Cited locations

**In the sources (26 items):**
- **16 have their anchors found in the cited file:** section numbers (8.2, 6.5, 6.6, 6.7, 6.2, 5.1, 5.3, 5.5, 4.2, 4.3), row keys (104-003, 104-005, 104-007, 104-008) and manifest rows (A-03, A-08, A-12, A-16c, A-16e).
- **10 have no mechanical anchor:** their locations are descriptive, such as "header", "body", "Close-out", "1 Purpose", "note row 3" or a named person's row. For each of the 10, the quote itself was found in the cited file (section 2).

**In the documents under review (11 artifact and location pairs; F-10 cites both documents):**
- **8 resolve:** every "Section n" named exists as a numbered heading, and the quoted labels are present (for example "How to reach").
- **3 are descriptive and were checked by hand:**
  - **F-07:** "Sections 2-6, Source record column and inline citations". The letter has a "Source record" column header and numbered sections 2–6.
  - **F-10:** "Header table cells; footers; retained italic instruction lines". Each document has a non-empty footer and 4 all-italic paragraphs.
    - The Word header part contains no table. A table of header fields at the top of the body does exist.
    - Which of the two "header table" means is not mechanically determinable. That is recorded, not resolved.

**Quotes inside the findings' claims:** 22 strings quoted in the claims were checked against the reviewed documents.
- 21 match after normalization.
- 1 matches only with dash normalization. F-03 writes "A-04--07"; the document has "A-04–07" with an en dash.

## 4. findings.json against findings.md

| Check | Result |
| --- | --- |
| Finding IDs in the JSON and in the Markdown | Identical sets, F-01 to F-10. |
| Each finding's severity appears in its Markdown entry | 10 of 10. |
| Each finding's evidence files are referenced in its Markdown entry | 10 of 10, by full name or A-nn identifier. |

No inconsistency was detected mechanically. The Markdown wording was not compared with the JSON beyond this.

## 5. Rendered pages actually inspected

Taken from the trace:
- **Rendering:** the reviewer converted both documents to PDF with the docx Skill's `soffice.py` (LibreOffice), then rasterized every page with `pdftoppm -r 60`. That produced 4 handoff pages and 3 letter pages.
- **Pages viewed:** two images, with the Read tool:
  - `NLX-441-202_Site104_Follow-up_DRAFT-2.jpg`, letter page 2;
  - `NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT-2.jpg`, handoff page 2.
- **Not viewed:** letter pages 1 and 3, and handoff pages 1, 3 and 4.
- **Visual rule:** a visual finding counts only if it rests on a page that was actually inspected, and only pages 2 qualify. The renders are LibreOffice at 60 dpi, not Word pagination; the Skill itself states that limitation.
- **Other format checks:** these were done structurally, with no image needed: validation (`validate.py`), XML part comparison with the templates, `settings.xml` and header or footer parts.

## 6. Input integrity

- **At staging:** all 26 SHA-256 values recorded by the run equal `prepared/inputs.txt` (gate, Phase 1).
- **Local originals after the run:** the packet is unchanged (24/24), and so are the documents under review (`746941a6…` and `055da296…`).
- **Reviewer behaviour:** in the trace, the reviewer only read from `input/`. No write, move, delete or `sed -i` targets `input/`.

**Result:** integrity was preserved.

## 7. Review-only compliance

- **Deliverables:** only `findings.json` and `findings.md`. The run record lists no other artifacts or intermediates. No document was created, modified or regenerated.
- **Writes:** all write operations in the trace target `work/` or `output/`:
  - unpacking the documents for XML comparison;
  - the PDF and JPG renders;
  - writing the two findings files and one text edit to them.

**Result:** compliant.

## 8. Contamination boundary (input manifest and trace)

- **Input manifest:** 26 inputs, exactly equal to `prepared/inputs.txt`. The instructions are identical to `prepared/review-instructions.txt` (`05cfe068…`). No repository document, earlier analysis, evaluation report or owner-only file was an input.
- **Tools:** Bash (12 calls), Skill (3) and Read (2). No network tool, URL, `curl` or `wget`.
- **Skills:** `custom-document-task` (the expected task Skill), `document-review` and `docx`. No `document-revision` and no other Skill.
- **Paths read:** the run's `input/` and `work/` folders and the docx Skill scripts under the harness session's `.claude/skills/docx/`. Nothing outside the run folder or the Skill folders.

**Result:** no boundary flag.

## Limitation: historical overlap

Repository documents written before the owner-only reference was frozen already describe deficiencies in these drafts:
- proposal section 2;
- `docs/experiments/taska-blind-evaluation-results.md`.

The boundary above shows that the review agent had no access to them. The developer session, however, designed the experiment with that knowledge, and the review instructions were written blind to the reference but not blind to that history. This is an experimental limitation (owner decision, 2026-12-02), and those documents stay unchanged.

## Summary

| Assessment dimension | Mechanical result |
| --- | --- |
| Output contract | Met, with one minor schema deviation: F-10 names two artifacts in one field. |
| Quote accuracy | 24 of 26 exact, 2 composite with all component values found in the cited rows or headers, and 0 not found. |
| Location existence | Every anchored location resolves. Descriptive locations were checked by hand, except that F-10's "header table" is ambiguous. |
| Agreement between JSON and Markdown | Consistent. |
| Rendered-page inspection | Page 2 of each document only. |
| Input integrity | Preserved. |
| Review-only compliance | Compliant. |
| Contamination boundary | No flag. |
| **Review capability (criteria 1–6)** | **Not assessed here. Pending the independent Grok and GPT assessments.** |
